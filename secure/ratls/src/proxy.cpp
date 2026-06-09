#include <ra_tls.h>

#include <openssl/err.h>
#include <openssl/ssl.h>
#include <openssl/x509.h>

#include <arpa/inet.h>
#include <netdb.h>
#include <sys/socket.h>
#include <unistd.h>

#include <atomic>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string>
#include <thread>
#include <utility>
#include <vector>

namespace {

using SslContext = std::unique_ptr<SSL_CTX, decltype(&SSL_CTX_free)>;
using SslHandle = std::unique_ptr<SSL, decltype(&SSL_free)>;

struct Endpoint {
    std::string host;
    std::string port;
};

Endpoint parse_endpoint(const std::string& value) {
    const std::size_t separator = value.rfind(':');
    if (separator == std::string::npos || separator == 0 || separator + 1 >= value.size()) {
        throw std::invalid_argument("endpoint must be host:port");
    }
    return {value.substr(0, separator), value.substr(separator + 1)};
}

void reject_insecure_dcap_overrides() {
    const char* names[] = {
        RA_TLS_ALLOW_OUTDATED_TCB_INSECURE,
        RA_TLS_ALLOW_HW_CONFIG_NEEDED,
        RA_TLS_ALLOW_SW_HARDENING_NEEDED,
        RA_TLS_ALLOW_DEBUG_ENCLAVE_INSECURE,
    };
    for (const char* name : names) {
        const char* value = std::getenv(name);
        if (value != nullptr && value[0] != '\0' && std::strcmp(value, "0") != 0) {
            throw std::runtime_error(std::string("insecure RA-TLS override is forbidden: ") + name);
        }
    }
}

std::string openssl_error() {
    const unsigned long code = ERR_get_error();
    if (code == 0) return "unknown OpenSSL error";
    char buffer[256]{};
    ERR_error_string_n(code, buffer, sizeof(buffer));
    return buffer;
}

int verify_ra_tls_certificate(X509_STORE_CTX* store, void*) {
    X509* certificate = X509_STORE_CTX_get0_cert(store);
    if (certificate == nullptr) return 0;
    const int size = i2d_X509(certificate, nullptr);
    if (size <= 0) return 0;
    std::vector<uint8_t> der(static_cast<std::size_t>(size));
    unsigned char* cursor = der.data();
    if (i2d_X509(certificate, &cursor) != size) return 0;

    ra_tls_verify_callback_results results{};
    const int result = ra_tls_verify_callback_extended_der(der.data(), der.size(), &results);
    if (result != 0) {
        std::cerr << "RA-TLS verification failed at stage " << static_cast<int>(results.err_loc)
                  << ", QVL result " << results.dcap.quote_verification_result << '\n';
        return 0;
    }
    return 1;
}

SslContext create_context(bool server) {
    reject_insecure_dcap_overrides();
    SslContext context(SSL_CTX_new(server ? TLS_server_method() : TLS_client_method()), SSL_CTX_free);
    if (!context) throw std::runtime_error(openssl_error());
    if (SSL_CTX_set_min_proto_version(context.get(), TLS1_3_VERSION) != 1) {
        throw std::runtime_error(openssl_error());
    }

    uint8_t* der_key = nullptr;
    uint8_t* der_certificate = nullptr;
    std::size_t der_key_size = 0;
    std::size_t der_certificate_size = 0;
    if (
        ra_tls_create_key_and_crt_der(
            &der_key,
            &der_key_size,
            &der_certificate,
            &der_certificate_size
        ) != 0
    ) {
        throw std::runtime_error("failed to create SGX quote-bound RA-TLS certificate");
    }

    const unsigned char* key_cursor = der_key;
    const unsigned char* certificate_cursor = der_certificate;
    EVP_PKEY* key = d2i_AutoPrivateKey(nullptr, &key_cursor, static_cast<long>(der_key_size));
    X509* certificate = d2i_X509(nullptr, &certificate_cursor, static_cast<long>(der_certificate_size));
    std::free(der_key);
    std::free(der_certificate);
    if (key == nullptr || certificate == nullptr) {
        EVP_PKEY_free(key);
        X509_free(certificate);
        throw std::runtime_error("failed to decode RA-TLS key or certificate");
    }
    const bool installed = SSL_CTX_use_PrivateKey(context.get(), key) == 1
        && SSL_CTX_use_certificate(context.get(), certificate) == 1
        && SSL_CTX_check_private_key(context.get()) == 1;
    EVP_PKEY_free(key);
    X509_free(certificate);
    if (!installed) throw std::runtime_error(openssl_error());

    SSL_CTX_set_cert_verify_callback(context.get(), verify_ra_tls_certificate, nullptr);
    SSL_CTX_set_verify(
        context.get(),
        SSL_VERIFY_PEER | SSL_VERIFY_FAIL_IF_NO_PEER_CERT,
        nullptr
    );
    return context;
}

int connect_tcp(const Endpoint& endpoint) {
    addrinfo hints{};
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;
    addrinfo* result = nullptr;
    if (getaddrinfo(endpoint.host.c_str(), endpoint.port.c_str(), &hints, &result) != 0) {
        throw std::runtime_error("DNS lookup failed for " + endpoint.host);
    }
    int socket_fd = -1;
    for (addrinfo* item = result; item != nullptr; item = item->ai_next) {
        socket_fd = socket(item->ai_family, item->ai_socktype, item->ai_protocol);
        if (socket_fd < 0) continue;
        if (connect(socket_fd, item->ai_addr, item->ai_addrlen) == 0) break;
        close(socket_fd);
        socket_fd = -1;
    }
    freeaddrinfo(result);
    if (socket_fd < 0) throw std::runtime_error("connection failed to " + endpoint.host);
    return socket_fd;
}

int listen_tcp(const Endpoint& endpoint) {
    addrinfo hints{};
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;
    hints.ai_flags = AI_PASSIVE;
    addrinfo* result = nullptr;
    const char* host = endpoint.host == "*" ? nullptr : endpoint.host.c_str();
    if (getaddrinfo(host, endpoint.port.c_str(), &hints, &result) != 0) {
        throw std::runtime_error("listen address lookup failed");
    }
    int socket_fd = -1;
    for (addrinfo* item = result; item != nullptr; item = item->ai_next) {
        socket_fd = socket(item->ai_family, item->ai_socktype, item->ai_protocol);
        if (socket_fd < 0) continue;
        int reuse = 1;
        setsockopt(socket_fd, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));
        if (bind(socket_fd, item->ai_addr, item->ai_addrlen) == 0 && listen(socket_fd, 128) == 0) break;
        close(socket_fd);
        socket_fd = -1;
    }
    freeaddrinfo(result);
    if (socket_fd < 0) throw std::runtime_error("failed to bind " + endpoint.host + ":" + endpoint.port);
    return socket_fd;
}

bool send_all(int socket_fd, const unsigned char* data, int size) {
    int offset = 0;
    while (offset < size) {
        const int written = static_cast<int>(send(socket_fd, data + offset, size - offset, MSG_NOSIGNAL));
        if (written <= 0) return false;
        offset += written;
    }
    return true;
}

bool ssl_write_all(SSL* ssl, const unsigned char* data, int size) {
    int offset = 0;
    while (offset < size) {
        const int written = SSL_write(ssl, data + offset, size - offset);
        if (written <= 0) return false;
        offset += written;
    }
    return true;
}

void proxy_streams(int plain_socket, SSL* ssl) {
    std::atomic<bool> running{true};
    std::thread tls_to_plain([&] {
        std::vector<unsigned char> buffer(64 * 1024);
        while (running) {
            const int size = SSL_read(ssl, buffer.data(), static_cast<int>(buffer.size()));
            if (size <= 0 || !send_all(plain_socket, buffer.data(), size)) break;
        }
        running = false;
        shutdown(plain_socket, SHUT_RDWR);
    });
    std::thread plain_to_tls([&] {
        std::vector<unsigned char> buffer(64 * 1024);
        while (running) {
            const int size = static_cast<int>(recv(plain_socket, buffer.data(), buffer.size(), 0));
            if (size <= 0 || !ssl_write_all(ssl, buffer.data(), size)) break;
        }
        running = false;
        shutdown(plain_socket, SHUT_RDWR);
    });
    tls_to_plain.join();
    plain_to_tls.join();
}

void handle_server_connection(int client_socket, SSL_CTX* context, Endpoint upstream) {
    SslHandle ssl(SSL_new(context), SSL_free);
    if (!ssl) {
        close(client_socket);
        return;
    }
    SSL_set_fd(ssl.get(), client_socket);
    if (SSL_accept(ssl.get()) != 1) {
        std::cerr << "RA-TLS handshake rejected: " << openssl_error() << '\n';
        close(client_socket);
        return;
    }
    try {
        const int upstream_socket = connect_tcp(upstream);
        proxy_streams(upstream_socket, ssl.get());
        close(upstream_socket);
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
    }
    SSL_shutdown(ssl.get());
    close(client_socket);
}

void handle_client_connection(int local_socket, SSL_CTX* context, Endpoint peer) {
    try {
        const int peer_socket = connect_tcp(peer);
        SslHandle ssl(SSL_new(context), SSL_free);
        if (!ssl) throw std::runtime_error(openssl_error());
        SSL_set_fd(ssl.get(), peer_socket);
        SSL_set_tlsext_host_name(ssl.get(), peer.host.c_str());
        if (SSL_connect(ssl.get()) != 1) {
            throw std::runtime_error("RA-TLS peer verification failed: " + openssl_error());
        }
        proxy_streams(local_socket, ssl.get());
        SSL_shutdown(ssl.get());
        close(peer_socket);
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
    }
    close(local_socket);
}

}  // namespace

int main(int argc, char** argv) {
    try {
        if (argc != 6 || std::string(argv[2]) != "--listen") {
            std::cerr << "usage: decrb-ratls-proxy server --listen HOST:PORT --upstream HOST:PORT\n"
                      << "       decrb-ratls-proxy client --listen HOST:PORT --peer HOST:PORT\n";
            return 2;
        }
        const std::string mode = argv[1];
        const std::string remote_flag = argv[4];
        if ((mode == "server" && remote_flag != "--upstream")
            || (mode == "client" && remote_flag != "--peer")) {
            throw std::invalid_argument("invalid mode/remote option");
        }
        OPENSSL_init_ssl(0, nullptr);
        const Endpoint listen_endpoint = parse_endpoint(argv[3]);
        const Endpoint remote_endpoint = parse_endpoint(argv[5]);
        const bool server = mode == "server";
        if (!server && mode != "client") throw std::invalid_argument("mode must be server or client");
        SslContext context = create_context(server);
        const int listener = listen_tcp(listen_endpoint);
        std::cout << "RA-TLS " << mode << " proxy listening on "
                  << listen_endpoint.host << ':' << listen_endpoint.port << '\n';
        while (true) {
            const int connection = accept(listener, nullptr, nullptr);
            if (connection < 0) continue;
            if (server) {
                std::thread(handle_server_connection, connection, context.get(), remote_endpoint).detach();
            } else {
                std::thread(handle_client_connection, connection, context.get(), remote_endpoint).detach();
            }
        }
    } catch (const std::exception& error) {
        std::cerr << "decrb-ratls-proxy: " << error.what() << '\n';
        return 1;
    }
}

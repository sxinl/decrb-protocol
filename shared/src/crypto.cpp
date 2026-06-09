#include "crypto.h"

#include <algorithm>
#include <iomanip>
#include <random>
#include <sstream>
#include <stdexcept>

namespace decrb::crypto {

namespace {

constexpr std::array<std::uint32_t, 64> K{
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u, 0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
    0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u, 0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
    0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu, 0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
    0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u, 0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
    0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u, 0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u, 0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
    0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u, 0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
    0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u, 0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u,
};

std::uint32_t rotr(std::uint32_t value, std::uint32_t bits) {
    return (value >> bits) | (value << (32 - bits));
}

void process_block(const Byte* block, std::array<std::uint32_t, 8>& state) {
    std::array<std::uint32_t, 64> w{};
    for (std::size_t i = 0; i < 16; i++) {
        w[i] = (static_cast<std::uint32_t>(block[i * 4]) << 24)
            | (static_cast<std::uint32_t>(block[i * 4 + 1]) << 16)
            | (static_cast<std::uint32_t>(block[i * 4 + 2]) << 8)
            | static_cast<std::uint32_t>(block[i * 4 + 3]);
    }
    for (std::size_t i = 16; i < 64; i++) {
        std::uint32_t s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >> 3);
        std::uint32_t s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >> 10);
        w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    auto [a, b, c, d, e, f, g, h] = state;
    for (std::size_t i = 0; i < 64; i++) {
        std::uint32_t s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        std::uint32_t ch = (e & f) ^ ((~e) & g);
        std::uint32_t temp1 = h + s1 + ch + K[i] + w[i];
        std::uint32_t s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        std::uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
        std::uint32_t temp2 = s0 + maj;
        h = g;
        g = f;
        f = e;
        e = d + temp1;
        d = c;
        c = b;
        b = a;
        a = temp1 + temp2;
    }
    state[0] += a;
    state[1] += b;
    state[2] += c;
    state[3] += d;
    state[4] += e;
    state[5] += f;
    state[6] += g;
    state[7] += h;
}

}  // namespace

Hash sha256(const Bytes& bytes) {
    std::array<std::uint32_t, 8> state{
        0x6a09e667u,
        0xbb67ae85u,
        0x3c6ef372u,
        0xa54ff53au,
        0x510e527fu,
        0x9b05688cu,
        0x1f83d9abu,
        0x5be0cd19u,
    };
    Bytes padded = bytes;
    std::uint64_t bit_length = static_cast<std::uint64_t>(bytes.size()) * 8;
    padded.push_back(0x80);
    while ((padded.size() % 64) != 56) padded.push_back(0);
    for (int shift = 56; shift >= 0; shift -= 8) padded.push_back(static_cast<Byte>(bit_length >> shift));
    for (std::size_t offset = 0; offset < padded.size(); offset += 64) process_block(padded.data() + offset, state);
    Hash output{};
    for (std::size_t i = 0; i < state.size(); i++) {
        output[i * 4] = static_cast<Byte>(state[i] >> 24);
        output[i * 4 + 1] = static_cast<Byte>(state[i] >> 16);
        output[i * 4 + 2] = static_cast<Byte>(state[i] >> 8);
        output[i * 4 + 3] = static_cast<Byte>(state[i]);
    }
    return output;
}

Hash sha256_many(const std::vector<Bytes>& parts) {
    return sha256(concat(parts));
}

Hash sha256_hashes(const std::vector<Hash>& hashes) {
    std::vector<Bytes> parts;
    parts.reserve(hashes.size());
    for (const auto& hash : hashes) parts.push_back(hash_to_bytes(hash));
    return sha256_many(parts);
}

Bytes concat(const std::vector<Bytes>& parts) {
    std::size_t total = 0;
    for (const auto& part : parts) total += part.size();
    Bytes out;
    out.reserve(total);
    for (const auto& part : parts) out.insert(out.end(), part.begin(), part.end());
    return out;
}

Bytes hash_to_bytes(const Hash& hash) {
    return Bytes(hash.begin(), hash.end());
}

Hash bytes_to_hash(const Bytes& bytes) {
    if (bytes.size() != 32) throw std::invalid_argument("hash requires exactly 32 bytes");
    Hash output{};
    std::copy(bytes.begin(), bytes.end(), output.begin());
    return output;
}

std::string to_hex(const Bytes& bytes) {
    std::ostringstream stream;
    stream << "0x";
    for (auto byte : bytes) stream << std::hex << std::setw(2) << std::setfill('0') << static_cast<int>(byte);
    return stream.str();
}

std::string to_hex(const Hash& hash) {
    return to_hex(hash_to_bytes(hash));
}

Bytes from_hex(const std::string& hex) {
    std::string body = hex.rfind("0x", 0) == 0 ? hex.substr(2) : hex;
    if (body.size() % 2 != 0) throw std::invalid_argument("hex string has odd length");
    Bytes output(body.size() / 2);
    for (std::size_t index = 0; index < output.size(); index++) {
        output[index] = static_cast<Byte>(std::stoul(body.substr(index * 2, 2), nullptr, 16));
    }
    return output;
}

bool constant_time_equal(const Bytes& left, const Bytes& right) {
    if (left.size() != right.size()) return false;
    Byte diff = 0;
    for (std::size_t index = 0; index < left.size(); index++) diff |= left[index] ^ right[index];
    return diff == 0;
}

Bytes random_bytes(std::size_t length) {
    Bytes bytes(length);
    std::random_device device;
    for (auto& byte : bytes) byte = static_cast<Byte>(device());
    return bytes;
}

}  // namespace decrb::crypto

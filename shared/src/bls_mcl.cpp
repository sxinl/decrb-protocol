#include "bls_mcl.h"

#include "crypto.h"

#include <mcl/bn.hpp>

#include <algorithm>
#include <mutex>
#include <stdexcept>

namespace decrb {
namespace {

std::once_flag init_flag;

std::string strip_hex(std::string value) {
    if (value.rfind("0x", 0) == 0 || value.rfind("0X", 0) == 0) value.erase(0, 2);
    return value;
}

std::string pad_left(std::string value, std::size_t width) {
    if (value.size() > width) throw std::invalid_argument("field element exceeds EIP-2537 width");
    return std::string(width - value.size(), '0') + value;
}

std::string encode_fp(const mcl::Fp& value) {
    return pad_left(value.getStr(16), 128);
}

std::string encode_g1(const mcl::G1& point_value) {
    if (point_value.isZero()) return "0x" + std::string(256, '0');
    mcl::G1 point = point_value;
    point.normalize();
    return "0x" + encode_fp(point.x) + encode_fp(point.y);
}

std::string encode_g2(const mcl::G2& point_value) {
    if (point_value.isZero()) return "0x" + std::string(512, '0');
    mcl::G2 point = point_value;
    point.normalize();
    return "0x" + encode_fp(point.x.a) + encode_fp(point.x.b)
        + encode_fp(point.y.a) + encode_fp(point.y.b);
}

mcl::G1 decode_g1(const std::string& encoded_value) {
    const std::string encoded = strip_hex(encoded_value);
    if (encoded.size() != 256) throw std::invalid_argument("G1 encoding must be 128 bytes");
    if (encoded.find_first_not_of('0') == std::string::npos) {
        mcl::G1 infinity;
        infinity.clear();
        return infinity;
    }
    mcl::Fp x;
    mcl::Fp y;
    x.setStr(encoded.substr(0, 128), 16);
    y.setStr(encoded.substr(128, 128), 16);
    mcl::G1 point;
    point.set(x, y);
    if (!point.isValid() || !point.isValidOrder()) throw std::invalid_argument("invalid G1 point");
    return point;
}

mcl::G2 decode_g2(const std::string& encoded_value) {
    const std::string encoded = strip_hex(encoded_value);
    if (encoded.size() != 512) throw std::invalid_argument("G2 encoding must be 256 bytes");
    mcl::Fp2 x;
    mcl::Fp2 y;
    x.a.setStr(encoded.substr(0, 128), 16);
    x.b.setStr(encoded.substr(128, 128), 16);
    y.a.setStr(encoded.substr(256, 128), 16);
    y.b.setStr(encoded.substr(384, 128), 16);
    mcl::G2 point;
    point.set(x, y);
    if (!point.isValid() || !point.isValidOrder()) throw std::invalid_argument("invalid G2 point");
    return point;
}

mcl::G1 map_digest(const std::string& digest_value) {
    const std::string digest = strip_hex(digest_value);
    if (digest.size() != 64) throw std::invalid_argument("digest must be 32 bytes");
    mcl::Fp field;
    field.setStr(digest, 16);
    mcl::G1 point;
    mcl::mapToG1(point, field);
    return point;
}

mcl::G2 generator() {
    mcl::G2 point;
    mcl::mapToG2(point, 1);
    return point;
}

MclSignature sign_point(const mcl::Fr& secret, const mcl::G1& message) {
    mcl::G1 signature;
    mcl::G1::mul(signature, message, secret);
    mcl::G1 negative;
    mcl::G1::neg(negative, message);
    return {encode_g1(signature), encode_g1(negative)};
}

std::string pop_digest(const std::string& public_key) {
    static const std::string domain = "DEC-RB:BLS-POP:v2";
    Bytes input(domain.begin(), domain.end());
    Bytes key = crypto::from_hex(public_key);
    input.insert(input.end(), key.begin(), key.end());
    return "0x" + crypto::to_hex(crypto::sha256(input));
}

}  // namespace

void MclBLS12381::initialize() {
    std::call_once(init_flag, [] {
        mcl::initPairing(mcl::BLS12_381);
    });
}

MclKeyMaterial MclBLS12381::keygen() {
    initialize();
    mcl::Fr secret;
    secret.setByCSPRNG();
    mcl::G2 public_key;
    mcl::G2::mul(public_key, generator(), secret);
    const std::string encoded_public_key = encode_g2(public_key);
    const MclSignature pop = sign_point(secret, map_digest(pop_digest(encoded_public_key)));
    return {
        "0x" + pad_left(secret.getStr(16), 64),
        encoded_public_key,
        pop.signature,
        pop.negative_message_point
    };
}

MclSignature MclBLS12381::sign_digest(
    const std::string& secret_key_hex,
    const std::string& digest_hex
) {
    initialize();
    mcl::Fr secret;
    secret.setStr(strip_hex(secret_key_hex), 16);
    if (secret.isZero()) throw std::invalid_argument("secret key must be non-zero");
    return sign_point(secret, map_digest(digest_hex));
}

std::string MclBLS12381::aggregate_signatures(const std::vector<std::string>& signatures) {
    initialize();
    if (signatures.empty()) throw std::invalid_argument("cannot aggregate zero signatures");
    mcl::G1 aggregate;
    aggregate.clear();
    for (const std::string& encoded : signatures) {
        mcl::G1::add(aggregate, aggregate, decode_g1(encoded));
    }
    return encode_g1(aggregate);
}

bool MclBLS12381::verify_digest(
    const std::string& public_key,
    const std::string& digest_hex,
    const std::string& signature
) {
    initialize();
    const mcl::G1 sig = decode_g1(signature);
    const mcl::G2 key = decode_g2(public_key);
    const mcl::G1 message = map_digest(digest_hex);
    mcl::Fp12 left;
    mcl::Fp12 right;
    mcl::pairing(left, sig, generator());
    mcl::pairing(right, message, key);
    return left == right;
}

}  // namespace decrb

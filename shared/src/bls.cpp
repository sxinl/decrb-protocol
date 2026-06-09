#include "bls.h"

#include "crypto.h"

#include <algorithm>

namespace decrb {

Bytes BLSSignature::sign_research(const std::string& secret_key, const Bytes& message) {
    return crypto::hash_to_bytes(crypto::sha256_many({Bytes(secret_key.begin(), secret_key.end()), message}));
}

bool BLSSignature::verify_research(const std::string& public_key, const Bytes& message, const Bytes& signature) {
    return crypto::constant_time_equal(sign_research(public_key, message), signature);
}

Bytes BLSSignature::aggregate_research(const std::vector<Bytes>& signatures) {
    std::vector<Bytes> sorted = signatures;
    std::sort(sorted.begin(), sorted.end());
    return crypto::hash_to_bytes(crypto::sha256_many(sorted));
}

bool BLSSignature::verify_aggregate_research(
    const std::vector<std::string>& public_keys,
    const Bytes& message,
    const Bytes& aggregate_signature
) {
    std::vector<Bytes> signatures;
    signatures.reserve(public_keys.size());
    for (const auto& key : public_keys) signatures.push_back(sign_research(key, message));
    return crypto::constant_time_equal(aggregate_research(signatures), aggregate_signature);
}

}  // namespace decrb

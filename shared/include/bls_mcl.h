#pragma once

#include <string>
#include <vector>

namespace decrb {

struct MclKeyMaterial {
    std::string secret_key;
    std::string public_key;
    std::string proof_of_possession;
    std::string negative_pop_message_point;
};

struct MclSignature {
    std::string signature;
    std::string negative_message_point;
};

/// Production BLS12-381 backend.
///
/// Signatures are G1 points and public keys are G2 points encoded exactly as
/// EIP-2537 uncompressed points. Message-to-curve is map_fp_to_g1(digest).
class MclBLS12381 {
public:
    static void initialize();
    static MclKeyMaterial keygen();
    static MclSignature sign_digest(const std::string& secret_key_hex, const std::string& digest_hex);
    static std::string aggregate_signatures(const std::vector<std::string>& signatures);
    static bool verify_digest(
        const std::string& public_key,
        const std::string& digest_hex,
        const std::string& signature
    );
};

}  // namespace decrb

#pragma once

#include "types.h"

#include <string>

namespace decrb {

class BLSSignature {
public:
    // Research adapter. Replace with mcl BLS12-381 in hardware-backed experiments.
    static Bytes sign_research(const std::string& secret_key, const Bytes& message);
    static bool verify_research(const std::string& public_key, const Bytes& message, const Bytes& signature);
    static Bytes aggregate_research(const std::vector<Bytes>& signatures);
    static bool verify_aggregate_research(
        const std::vector<std::string>& public_keys,
        const Bytes& message,
        const Bytes& aggregate_signature
    );
};

}  // namespace decrb

#pragma once

#include "challenge-handler.h"

namespace decrb::enclave {

struct LocalProof {
    Hash statement_hash{};
    Bytes proof;
};

class LocalProver {
public:
    static LocalProof generate_research_proof(const std::string& secret_key, const Opening& opening);
};

}  // namespace decrb::enclave

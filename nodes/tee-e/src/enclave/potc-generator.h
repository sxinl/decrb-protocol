#pragma once

#include "../../../../shared/include/types.h"

#include <string>

namespace decrb::enclave {

class PoTCGenerator {
public:
    static PoTC generate(
        const std::string& secret_key,
        const Hash& task_id,
        const Hash& tee_id,
        const Hash& vse_id,
        const Hash& lease_id,
        const RDT& rdt,
        const Hash& tl1_root,
        const Hash& tl2_root,
        const Hash& out_commit,
        std::uint64_t seq_next,
        std::uint64_t epoch
    );
};

}  // namespace decrb::enclave

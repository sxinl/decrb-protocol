#pragma once

#include "../../../../shared/include/types.h"

namespace decrb::enclave {

struct Checkpoint {
    Hash task_id{};
    std::uint64_t last_sequence{};
    Hash checkpoint_root{};
    Hash trace_witness_hash{};
    Hash tl1_root{};
    Hash tl2_root{};
    Hash out_commit{};
};

class RecoveryManager {
public:
    static bool can_restore(const Hash& old_mrenclave, const Hash& new_mrenclave, const Hash& old_vse, const Hash& new_vse);
    static void assert_commitments_unchanged(const Checkpoint& checkpoint, const Hash& tl1, const Hash& tl2, const Hash& out);
};

}  // namespace decrb::enclave

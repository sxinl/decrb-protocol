#include "recovery.h"

#include <stdexcept>

namespace decrb::enclave {

bool RecoveryManager::can_restore(const Hash& old_mrenclave, const Hash& new_mrenclave, const Hash& old_vse, const Hash& new_vse) {
    return old_mrenclave == new_mrenclave || old_vse == new_vse;
}

void RecoveryManager::assert_commitments_unchanged(const Checkpoint& checkpoint, const Hash& tl1, const Hash& tl2, const Hash& out) {
    if (checkpoint.tl1_root != tl1 || checkpoint.tl2_root != tl2 || checkpoint.out_commit != out) {
        throw std::runtime_error("checkpoint commitments changed during recovery");
    }
}

}  // namespace decrb::enclave

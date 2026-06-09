#include "potc-generator.h"

#include "../../../../shared/include/bls.h"
#include "../../../../shared/include/crypto.h"

namespace decrb::enclave {

PoTC PoTCGenerator::generate(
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
) {
    Hash rdt_hash = crypto::sha256_hashes({rdt.task_id, rdt.tee_id, rdt.refs_root, rdt.bundle_root});
    Hash h_receipt = crypto::sha256_hashes({task_id, tee_id, vse_id, lease_id, rdt_hash, tl1_root, tl2_root, out_commit});
    Bytes message = crypto::concat({
        crypto::hash_to_bytes(h_receipt),
        crypto::hash_to_bytes(rdt_hash),
        crypto::hash_to_bytes(task_id),
        Bytes(reinterpret_cast<Byte*>(&seq_next), reinterpret_cast<Byte*>(&seq_next) + sizeof(seq_next)),
        Bytes(reinterpret_cast<Byte*>(&epoch), reinterpret_cast<Byte*>(&epoch) + sizeof(epoch)),
    });
    return {h_receipt, BLSSignature::sign_research(secret_key, message)};
}

}  // namespace decrb::enclave

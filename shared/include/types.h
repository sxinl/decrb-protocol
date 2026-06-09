#pragma once

#include <array>
#include <cstdint>
#include <string>
#include <vector>

namespace decrb {

using Byte = std::uint8_t;
using Bytes = std::vector<Byte>;
using Hash = std::array<Byte, 32>;

struct TaskManifest {
    Hash task_id{};
    Hash vse_id{};
    Hash graph_root{};
    Hash refs_root{};
    Hash input_policy_hash{};
    Hash output_policy_hash{};
    std::uint64_t epoch{};
    std::uint64_t deadline{};
};

struct RDT {
    Hash task_id{};
    Hash tee_id{};
    Hash refs_root{};
    Hash bundle_root{};
    std::uint16_t n{};
    std::uint16_t k{};
    Bytes signer_bitmap;
    Bytes aggregated_signature;
};

struct ExecutionEvent {
    std::uint32_t index{};
    Hash op_hash{};
    Hash dep_hash{};
    Hash input_root{};
    Hash output_root{};
    Hash previous_state{};
    Hash next_state{};
    Hash resource_token{};
    std::uint8_t criticality{};
};

struct PoTC {
    Hash h_receipt{};
    Bytes signature;
};

struct PoSECert {
    Hash task_id{};
    bool accepted{};
    Bytes aggregated_signature;
};

}  // namespace decrb

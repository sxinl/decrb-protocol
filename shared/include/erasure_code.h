#pragma once

#include "types.h"

#include <vector>

namespace decrb {

struct EncodedShards {
    std::vector<Bytes> shards;
    std::size_t original_length{};
    std::uint16_t n{};
    std::uint16_t k{};
};

class ErasureCoder {
public:
    static EncodedShards encode_xor_research(const Bytes& data, std::uint16_t n, std::uint16_t k);
    static Bytes decode_xor_research(
        const std::vector<std::pair<std::uint16_t, Bytes>>& shards,
        std::uint16_t n,
        std::uint16_t k,
        std::size_t original_length
    );
};

}  // namespace decrb

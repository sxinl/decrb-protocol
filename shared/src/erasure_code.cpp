#include "erasure_code.h"

#include <algorithm>
#include <stdexcept>

namespace decrb {

EncodedShards ErasureCoder::encode_xor_research(const Bytes& data, std::uint16_t n, std::uint16_t k) {
    if (k == 0 || n <= k) throw std::invalid_argument("expected 0 < k < n");
    std::size_t shard_size = std::max<std::size_t>(1, (data.size() + k - 1) / k);
    std::vector<Bytes> shards;
    shards.reserve(n);
    for (std::uint16_t index = 0; index < k; index++) {
        Bytes shard(shard_size);
        std::size_t begin = index * shard_size;
        std::size_t end = std::min(data.size(), begin + shard_size);
        if (begin < data.size()) std::copy(data.begin() + begin, data.begin() + end, shard.begin());
        shards.push_back(std::move(shard));
    }
    Bytes parity(shard_size);
    for (const auto& shard : shards) {
        for (std::size_t i = 0; i < shard.size(); i++) parity[i] ^= shard[i];
    }
    while (shards.size() < n) shards.push_back(parity);
    return {shards, data.size(), n, k};
}

Bytes ErasureCoder::decode_xor_research(
    const std::vector<std::pair<std::uint16_t, Bytes>>& shards,
    std::uint16_t,
    std::uint16_t k,
    std::size_t original_length
) {
    if (shards.size() < k) throw std::invalid_argument("not enough shards");
    std::vector<Bytes> data_shards(k);
    std::size_t shard_size = shards.front().second.size();
    for (const auto& [index, shard] : shards) {
        if (index < k) data_shards[index] = shard;
    }
    for (std::uint16_t index = 0; index < k; index++) {
        if (data_shards[index].empty()) throw std::invalid_argument("research XOR decode needs all data shards");
    }
    Bytes output;
    output.reserve(k * shard_size);
    for (const auto& shard : data_shards) output.insert(output.end(), shard.begin(), shard.end());
    output.resize(original_length);
    return output;
}

}  // namespace decrb

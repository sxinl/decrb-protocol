#pragma once

#include "types.h"

#include <string>

namespace decrb::crypto {

Hash sha256(const Bytes& bytes);
Hash sha256_many(const std::vector<Bytes>& parts);
Hash sha256_hashes(const std::vector<Hash>& hashes);
Bytes concat(const std::vector<Bytes>& parts);
Bytes hash_to_bytes(const Hash& hash);
Hash bytes_to_hash(const Bytes& bytes);
std::string to_hex(const Bytes& bytes);
std::string to_hex(const Hash& hash);
Bytes from_hex(const std::string& hex);
bool constant_time_equal(const Bytes& left, const Bytes& right);
Bytes random_bytes(std::size_t length);

}  // namespace decrb::crypto

#pragma once

#include "types.h"

#include <string>

namespace decrb::utils {

Bytes read_file(const std::string& path);
void write_file(const std::string& path, const Bytes& bytes);
void require(bool condition, const std::string& message);

}  // namespace decrb::utils

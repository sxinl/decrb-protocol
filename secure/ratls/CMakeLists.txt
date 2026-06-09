cmake_minimum_required(VERSION 3.20)
project(decrb_ratls_proxy LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(OpenSSL 3 REQUIRED)
set(GRAMINE_RATLS_ROOT "" CACHE PATH "Gramine RA-TLS build/install prefix")
find_path(RATLS_INCLUDE_DIR ra_tls.h
  HINTS "${GRAMINE_RATLS_ROOT}/include" "${GRAMINE_RATLS_ROOT}/tools/sgx/ra-tls")
find_library(RATLS_ATTEST_LIBRARY NAMES ra_tls_attest
  HINTS "${GRAMINE_RATLS_ROOT}/lib" "${GRAMINE_RATLS_ROOT}/lib/x86_64-linux-gnu")
find_library(RATLS_VERIFY_LIBRARY NAMES ra_tls_verify_dcap
  HINTS "${GRAMINE_RATLS_ROOT}/lib" "${GRAMINE_RATLS_ROOT}/lib/x86_64-linux-gnu")

if(NOT RATLS_INCLUDE_DIR OR NOT RATLS_ATTEST_LIBRARY OR NOT RATLS_VERIFY_LIBRARY)
  message(FATAL_ERROR "Gramine DCAP RA-TLS headers/libraries were not found")
endif()

add_executable(decrb-ratls-proxy src/proxy.cpp)
target_include_directories(decrb-ratls-proxy PRIVATE "${RATLS_INCLUDE_DIR}")
target_link_libraries(decrb-ratls-proxy PRIVATE
  OpenSSL::SSL
  OpenSSL::Crypto
  "${RATLS_ATTEST_LIBRARY}"
  "${RATLS_VERIFY_LIBRARY}"
  pthread
)
target_compile_options(decrb-ratls-proxy PRIVATE -Wall -Wextra -Wpedantic -Werror)

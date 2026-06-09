cmake_minimum_required(VERSION 3.20)
project(decrb_shared LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
option(DECRB_ENABLE_MCL "Build the production mcl BLS12-381 backend" OFF)
option(DECRB_ALLOW_INSECURE_TEST_BACKEND "Build the research signature adapter" ON)

add_library(decrb_shared STATIC
  src/types.cpp
  src/crypto.cpp
  src/merkle.cpp
  src/erasure_code.cpp
  src/utils.cpp
)

target_include_directories(decrb_shared PUBLIC include)
if(DECRB_ALLOW_INSECURE_TEST_BACKEND)
  target_sources(decrb_shared PRIVATE src/bls.cpp)
  target_compile_definitions(decrb_shared PUBLIC DECRB_ALLOW_INSECURE_TEST_BACKEND=1)
endif()

if(DECRB_ENABLE_MCL)
  if(NOT DEFINED MCL_ROOT)
    message(FATAL_ERROR "Set MCL_ROOT to a checked-out herumi/mcl source tree")
  endif()
  target_sources(decrb_shared PRIVATE src/bls_mcl.cpp)
  target_include_directories(decrb_shared PUBLIC "${MCL_ROOT}/include")
  target_link_libraries(decrb_shared PUBLIC "${MCL_ROOT}/lib/libmcl.a")
  target_compile_definitions(decrb_shared PUBLIC
    DECRB_ENABLE_MCL=1
    MCL_FP_BIT=384
    MCL_FR_BIT=256
    MCL_STATIC_CODE=1
  )
  add_executable(decrb-bls tools/bls_cli.cpp)
  target_link_libraries(decrb-bls PRIVATE decrb_shared)
endif()

enable_testing()
add_executable(decrb_shared_smoke tests/smoke.cpp)
target_link_libraries(decrb_shared_smoke PRIVATE decrb_shared)
add_test(NAME decrb_shared_smoke COMMAND decrb_shared_smoke)

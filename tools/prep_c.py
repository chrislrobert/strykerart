#!/usr/bin/env python3
"""Make a modern-compilable copy of one of Tim Stryker's DIB*.C sources.

The original file is never modified; the adapted copy is written to the
output path.  Only mechanical portability edits are made (see compat.h)."""
import re
import sys

src_path, out_path = sys.argv[1], sys.argv[2]
s = open(src_path, encoding='latin-1').read().replace('\r', '').replace('\x1a', '')

# 1. BMP header with 16-bit ints / 32-bit longs, packed, as Turbo C laid it out
s = re.sub(r'struct dibhdr \{.*?\} dibhdr;', '''#pragma pack(push,1)
struct dibhdr {
     int16_t type; int32_t size; int16_t reserved1; int16_t reserved2; int32_t offbits;
     int32_t bisize; int32_t width; int32_t height; int16_t planes; int16_t bitcount;
     int32_t compression; int32_t sizeimage; int32_t xpelspermeter; int32_t ypelspermeter;
     int32_t clrused; int32_t clrimportant;
} dibhdr;
#pragma pack(pop)''', s, flags=re.S)
s = s.replace("dibhdr.type='BM';", 'dibhdr.type=0x4D42;')

# 2. drop K&R-era library prototypes that clash with the real headers
s = re.sub(r'^\s*(void\s+exit\(int exicod\);|int\s+atoi\(char \*stg\);|void\s+srand\(unsigned seed\);|int\s+rand\(void\);|char \*spr\(char \*ctlstg,\.\.\.\);)\s*$',
           '', s, flags=re.M)

# 3. void main -> int main
s = re.sub(r'void\s*\nmain\(', 'int\nmain(', s)

# 4. pic() returning char from a double expression: return a long instead,
#    the low byte is what fputc writes, exactly as the original did.
s = re.sub(r'\bchar(\s+)pic\(', r'long\1pic(', s)

# 5. byte stores into colour structs: truncate-then-low-byte semantics
def fix_assign(m):
    lhs, op, rhs = m.group(1), m.group(2), m.group(3)
    if op == '=':
        return f'{lhs}=TOBYTE({rhs});'
    return f'{lhs}=TOBYTE({lhs}+({rhs}));'
s = re.sub(r'(retval\.(?:red|green|blue))\s*(\+=|=)\s*([^;]+);', fix_assign, s)

# 6. silence per-pixel progress prints (DIBMAN prints every pixel)
s = re.sub(r'printf\("%d   ",count\);', '', s)

open(out_path, 'w').write('#include "compat.h"\n' + s)

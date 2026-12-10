/* Compatibility shim so Tim Stryker's 1993-95 Turbo C sources build with a
   modern compiler, emulating the behaviours that affect pixel output:
     - Borland/Turbo C rand() (LCG, 15-bit results, default seed 1)
     - float->char stores truncate to a long, then keep the low byte (FTOL)
     - 'char' is unsigned (the original build used tcc -K)                 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>
#include <stdint.h>
#include <math.h>

static uint32_t tc_seed = 1;
static void tc_srand(unsigned s) { tc_seed = s; }
static int tc_rand(void) {
    tc_seed = tc_seed * 0x015A4E35u + 1u;
    return (int)((tc_seed >> 16) & 0x7FFF);
}
#define srand tc_srand
#define rand  tc_rand

#define TOBYTE(v) ((unsigned char)(long)(v))

static char *spr(char *ctl, ...) {
    static char buf[256];
    va_list ap; va_start(ap, ctl); vsprintf(buf, ctl, ap); va_end(ap);
    return buf;
}

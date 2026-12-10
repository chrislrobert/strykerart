/***************************************************************************/
/*                                                                         */
/*   DIB.C                                                                 */
/*                                                                         */
/*   Copyright (C) 1993 Tim Stryker              All rights reserved.      */
/*                                                                         */
/*   This program outputs DIB (BMP) files for use as Windows wallpaper,    */
/*   canvases, etc.  Command format is:                                    */
/*                                                                         */
/*        DIB scale [nwide  nhigh [filename]]                              */
/*                                                                         */
/*            scale is an integer: 1 for full size, 10 for 1/10 size, etc. */
/*            nwide is the number of pixels wide (default: 1280)           */
/*            nhigh is the number of pixels high (default: 1024)           */
/*            filespec is the output filename (default: CARPET)            */
/*                                                                         */
/*   The filename must be no more than 6 characters, and must not have     */
/*   a file extension appended to it.                                      */
/*   The color patterns and equations generating a particular image are    */
/*   intended to be set by tinkering with this source code.                */
/*                                                                         */
/*                                                - T. Stryker 10/22/93    */
/*                                                                         */
/***************************************************************************/

#include "stdio.h"
#include "string.h"
#include "math.h"

#define min(a,b)        (((a) < (b)) ? (a) : (b))
#define max(a,b)        (((a) > (b)) ? (a) : (b))
#define abs(a)          (((a) < 0) ? -(a) : (a))

#define NREG 6
#define SREG (216/NREG)

#define NLINES 4
static struct line {
     double x;
     double y;
     double z;
} lines[NLINES]={
//     -483,    -276,       -176,
//      900,   -1100,        100,
//     -750,    -650,       -750,
//      120,    -807,        307,
     -250,     311,       -411,
     -600,    -330,        900,
     -150,    -207,       -250,
      400,     125,        500
};

struct dibhdr {
     int  type;
     long size;
     int  reserved1;
     int  reserved2;
     long offbits;

     long bisize;
     long width;
     long height;
     int  planes;
     int  bitcount;
     long compression;
     long sizeimage;
     long xpelspermeter;
     long ypelspermeter;
     long clrused;
     long clrimportant;
} dibhdr;

struct rgbtrip {
     char blue;
     char green;
     char red;
} rgbtrip;

double dss;
int sn;
double picsc;
int xchunk,ychunk;

char *outfn;

#define RGB(r,g,b) ((long)(((char)(r)|((int)(g)<<8))|(((long)(b))<<16)))

int nwide,nhigh;
int xpcs,ypcs;

void   srand(unsigned seed);
int    rand(void);

void            mkfile(int xstart,int ystart);
struct rgbtrip *pic(double x,double y);
void            prepic(void);
int             space(double x,double y,double z);
double           funval(double x,double y,double z);

void exit(int exicod);
int  atoi(char *stg);

void
main(int argc,char *argv[])
{
     int i,j;

     outfn="carpet";
     nwide=1280;
     nhigh=1024;
     xpcs=1;
     ypcs=1;
     switch (argc) {
     default:
          printf("Command format: DIB scale [nwide  nhigh [outfn]]\n");
          printf("      defaults:            1280   1024   carpet");
          exit(1);
     case 5:
          outfn=argv[4];
     case 4:
          nhigh=atoi(argv[3]);
          nwide=atoi(argv[2]);
     case 2:
          sn=atoi(argv[1]);
     }
     picsc=1280.0/nwide;
     xchunk=nwide/xpcs;
     ychunk=nhigh/ypcs;
     prepic();
     for (j=-nhigh/2 ; j < nhigh/2 ; j+=ychunk) {
          for (i=-nwide/2 ; i < nwide/2 ; i+=xchunk) {
               mkfile(i,j);
          }
     }
}

void
mkfile(int xstart,int ystart)
{
     FILE *fp;
     char fs[80];
     int i,j;
     struct rgbtrip *trip;

     strcpy(fs,outfn);
     if (xpcs > 1 || ypcs > 1) {
          sprintf(&fs[strlen(fs)],"%c%c",'a'+ystart/ychunk,'1'+xstart/xchunk);
     }
     strcat(fs,".bmp");
     if ((fp=fopen(fs,"wb")) == NULL) {
          printf("Error: can't open '%s' for output",fs);
          exit(2);
     }

     dibhdr.type='BM';
     dibhdr.offbits=sizeof(dibhdr);
     dibhdr.size=dibhdr.offbits+xchunk/sn*ychunk/sn*3;

     dibhdr.bisize=40;
     dibhdr.width=xchunk/sn;
     dibhdr.height=ychunk/sn;
     dibhdr.planes=1;
     dibhdr.bitcount=24;

     fwrite(&dibhdr,1,sizeof(struct dibhdr),fp);
     for (j=ystart+ychunk-1 ; j >= ystart ; j-=sn) {
          printf("done: %d%%\r",(int)(100-(j-ystart)*100L/ychunk));
          for (i=xstart ; i < xstart+xchunk ; i+=sn) {
               trip=pic(i*picsc,j*picsc+40);
               fputc(trip->blue,fp);
               fputc(trip->green,fp);
               fputc(trip->red,fp);
          }
     }
     fclose(fp);
}

void
prepic(void)
{
     dss=nwide*picsc/70.0;
}

static struct rgbtrip retval;

struct rgbtrip *
pic(double x,double y)
{
     double xinc,yinc,z;

     xinc=x/640./3.*10.;
     yinc=y/512./3.*10.;
     retval.red=0;
     retval.green=0;
     retval.blue=0;
     for (z=0. ; z < 1000. ; x+=xinc,y+=yinc,z+=10.) {
          if (space(x,y,z)) {
               break;
          }
     }
     x-=xinc;
     y-=yinc;
     z-=10.;
     xinc/=10.;
     yinc/=10.;
     for ( ; z < 1000 ; x+=xinc,y+=yinc,z++) {
          if (space(x,y,z)) {
               break;
          }
     }
     return(&retval);
}

int
space(double x,double y,double z)
{
     double ctrdist,x2sq,y2sq,z2sq,sumsq,zsq;
     int i;
     static struct ball {
          double x;
          double y;
          double z;
          double thresh;
          double inradsq;
          double outradsq;
          double inrad;
          double outrad;
     } balls[]={
            150,   220,     200,    .2,    75.*75., 200.*200., 75.,   200.,
           -100,  -100,     400,    .2,  380.*380., 400.*400.,380.,   400.,
           -200,   300,     350,    .1,  100.*100., 300.*300.,100.,   300.
     };
#define T1 75.
#define T2 150.
#define T3 300.

     if (z > 500.) {
          if (funval(y,x,z) < .15 || z > 998.) {
               zsq=(z-950)*(z-950);
               ctrdist=sqrt(x*x+y*y+zsq);
               retval.blue= (ctrdist <  50. ? 255 : 255.* 50./ctrdist);
               retval.green=(ctrdist < 150. ? 255 : 255.*150./ctrdist);
               retval.red=  (ctrdist < 400. ? 255 : 255.*400./ctrdist);
               return(1);
          }
     }
     for (i=0 ; i < sizeof(balls)/sizeof(struct ball) ; i++) {
          x2sq=x-balls[i].x;
          if (abs(x2sq) > balls[i].outrad) {
               continue;
          }
          y2sq=y-balls[i].y;
          if (abs(y2sq) > balls[i].outrad) {
               continue;
          }
          z2sq=z-balls[i].z;
          if (abs(z2sq) > balls[i].outrad) {
               continue;
          }
          sumsq=x2sq*x2sq+y2sq*y2sq+z2sq*z2sq;
          if (sumsq < balls[i].outradsq && sumsq > balls[i].inradsq) {
               if (funval(x,y,z) < balls[i].thresh) {
                    ctrdist=(sqrt(sumsq)-balls[i].inrad)/
                             (balls[i].outrad-balls[i].inrad)*500.;
                    switch (i%3) {
                    case 0:
                         retval.green=(ctrdist <  T1 ? 255 : 255.*T1/ctrdist);
                         retval.red=(ctrdist < T2 ? 255 : 255.*T2/ctrdist);
                         retval.blue=retval.red;
                         break;
                    case 1:
                         retval.blue=(ctrdist < T1 ? 255 : 255.*T1/ctrdist);
                         retval.green=(ctrdist < T3 ? 255 : 255.*T3/ctrdist);
                         retval.red=retval.green;
                         break;
                    case 2:
                         retval.red=(ctrdist < T1 ? 255 : 255.*T1/ctrdist);
                         retval.green=(ctrdist < T2 ? 255 : 255.*T2/ctrdist);
                         retval.blue=(ctrdist < 250 ? 255 : 255.*250/ctrdist);
                         break;
                    }
                    return(1);
               }
          }
     }
     return(0);
}

double
funval(double x,double y,double z)
{
     double sum,dx,dy,dz,ds;
     int i;

     sum=0;
     for (i=0 ; i < NLINES ; i++) {
          dx=(x-lines[i].x);
          dy=(y-lines[i].y);
          dz=(z-lines[i].z);
          ds=sqrtl(dx*dx+dy*dy+dz*dz);
          ds=ds/dss;
          sum+=cos(ds);
     }
     return(abs(sum));
}


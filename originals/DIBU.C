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

#define NBALLS 16
static struct ball {
     float x;
     float y;
     float z;
     float lowthr;
     float hithr;
     float inradsq;
     float outradsq;
     float inrad;
     float outrad;
} balls[NBALLS];

#define NLINES 12
static struct line {
     float x;
     float y;
     float z;
} lines[NLINES]={
//     -483,    -276,       -176,
//      900,   -1100,        100,
//     -750,    -650,       -750,
//      120,    -807,        307,
     -2500,     3110,       -4110,
     -3000,    -6300,        9000,
     -1500,    -2070,       -2500,
      4000,     5250,        1000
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

float dss;
int sn;
float picsc;
int xchunk,ychunk;

char *outfn;

#define RGB(r,g,b) ((long)(((char)(r)|((int)(g)<<8))|(((long)(b))<<16)))

int nwide,nhigh;
int xpcs,ypcs;
int fineres;

void   srand(unsigned seed);
int    rand(void);

void            mkfile(int xstart,int ystart);
struct rgbtrip *pic(float x,float y);
void            prepic(void);
int             space(float x,float y,float z);
void            addcol(float ctrdist,int i);
float           funval(float x,float y,float z);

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
               trip=pic(i*picsc,j*picsc);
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
     int i,maxsiz2;
     struct ball *balptr;

     srand(10);  //9 is kind of interesting
     for (i=0,balptr=balls ; i < NBALLS ; i++,balptr++) {
          balptr->x=rand()%1280-640;
          balptr->y=rand()%1024-512;
          balptr->z=rand()%400+300;
          balptr->lowthr=(rand()%1000)/-1000.;
//        balptr->hithr=(rand()%1000)/1000.;
          balptr->hithr=balptr->lowthr+.4;
          maxsiz2=(500-abs(balptr->z-500.))/2;
          balptr->outrad=(rand()%maxsiz2)+maxsiz2;
//        balptr->inrad=(rand()%(int)balptr->outrad/2)+balptr->outrad/2-10.;
          balptr->inrad=balptr->outrad-20;
          balptr->outradsq=balptr->outrad*balptr->outrad;
          balptr->inradsq=balptr->inrad*balptr->inrad;
     }
     dss=nwide*picsc/200.0;
}

static struct rgbtrip retval;

struct rgbtrip *
pic(float x,float y)
{
     float xinc,yinc,z;

     xinc=x/640./6.*10.;
     yinc=y/512./6.*10.;
     retval.red=0;
     retval.green=0;
     retval.blue=0;
     fineres=0;
     for (z=0. ; z < 1000. ; x+=xinc,y+=yinc,z+=10.) {
          if (space(x,y,z)) {
               break;
          }
     }
     fineres=1;
     x-=xinc;
     y-=yinc;
     z-=10.;
     xinc/=10.;
     yinc/=10.;
     for ( ; z < 1000. ; x+=xinc,y+=yinc,z++) {
          if (space(x,y,z)) {
               break;
          }
     }
     return(&retval);
}

int
space(float x,float y,float z)
{
     float ctrdist,x2sq,y2sq,z2sq,sumsq,zsq,fval,adder;
     float ctrdist1,ctrdist2,ctrdist3;
     int i;
     struct ball *balptr;

#define T1 20.
#define T2 62.
#define T3 150.

/*
     if (z > 500.) {
          fval=funval(x,y,z);
          if ((fval < .15 && fval > -.15) || z > 998.) {
               zsq=(z-950)*(z-950);
               ctrdist1=sqrt(x*x+y*y+zsq);
               x+=300;
               y-=250;
               ctrdist2=sqrt(x*x+y*y+zsq);
               x-=500;
               y+=500;
               ctrdist3=sqrt(x*x+y*y+zsq);
               ctrdist=min(min(ctrdist1,ctrdist2),ctrdist3);
               retval.red  =(ctrdist < 100. ? 255 : 255.*100./ctrdist);
               retval.green=(ctrdist < 150. ? 255 : 255.*150./ctrdist);
               retval.blue =(ctrdist < 225. ? 255 : 255.*225./ctrdist);
               return(1);
          }
     }
*/
     for (i=0,balptr=balls ; i < NBALLS ; i++,balptr++) {
          x2sq=x-balptr->x;
          if (abs(x2sq) > balptr->outrad) {
               continue;
          }
          y2sq=y-balptr->y;
          if (abs(y2sq) > balptr->outrad) {
               continue;
          }
          z2sq=z-balptr->z;
          if (abs(z2sq) > balptr->outrad) {
               continue;
          }
          if (!fineres) {
               return(1);
          }
          sumsq=x2sq*x2sq+y2sq*y2sq+z2sq*z2sq;
          if (sumsq < balptr->outradsq && sumsq > balptr->inradsq) {
               adder=i*100.;
               fval=funval(x+adder,y+adder,z);
               if (fval < balptr->hithr && fval > balptr->lowthr) {
                    ctrdist=(sqrt(sumsq)-balptr->inrad)/
                            (balptr->outrad-balptr->inrad)*500.;
                    addcol(ctrdist,i%6);
                    addcol(ctrdist,i%5);
                    return(1);
               }
          }
     }
     return(0);
}

void
addcol(float ctrdist,int i)
{
     int qty1,qty2,qty3;

     switch (i) {
     case 0:
          qty1=(ctrdist < T1 ? 255 : 255.*T1/ctrdist)/2;
          qty2=(ctrdist < T2 ? 255 : 255.*T2/ctrdist)/2;
          qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
          retval.blue+=qty1;
          retval.green+=qty2;
          retval.red+=qty3;
          break;
     case 1:
          qty1=(ctrdist < T1 ? 255 : 255.*T1/ctrdist)/2;
          qty2=(ctrdist < T2 ? 255 : 255.*T2/ctrdist)/2;
          qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
          retval.green+=qty1;
          retval.blue+=qty2;
          retval.red+=qty3;
          break;
     case 2:
          qty1=(ctrdist < T1 ? 255 : 255.*T1/ctrdist)/2;
          qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
          retval.green+=qty1;
          retval.blue+=qty1;
          retval.red+=qty3;
          break;
     case 3:
          qty2=(ctrdist < T2 ? 255 : 255.*T2/ctrdist)/2;
          qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
          retval.blue+=128;
          retval.green+=qty2;
          retval.red+=qty3;
          break;
     case 4:
          qty1=(ctrdist < T1 ? 255 : 255.*T1/ctrdist)/2;
          qty2=(ctrdist < T2 ? 255 : 255.*T2/ctrdist)/2;
          qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
          retval.red+=qty1;
          retval.green+=qty2;
          retval.blue+=qty3;
          break;
     case 5:
          qty1=(ctrdist < T1 ? 255 : 255.*T1/ctrdist)/2;
          qty2=(ctrdist < T2 ? 255 : 255.*T2/ctrdist)/2;
          qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
          retval.green+=qty1;
          retval.red+=qty2;
          retval.blue+=qty3;
          break;
     }
}

float
funval(float x,float y,float z)
{
     float sum,dx,dy,dz,ds;
     int i;

     sum=0;
     for (i=0 ; i < NLINES ; i++) {
          dx=(x-lines[i].x);
          dy=(y-lines[i].y);
          dz=(z-lines[i].z);
          ds=sqrtl(dx*dx+dy*dy+dz*dz);
          ds=ds/dss/(i+1);
          sum+=cos(ds);
     }
     return(sum);
}


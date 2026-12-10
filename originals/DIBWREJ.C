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

#define NCTRS 5
static struct ctr {
     double x;
     double y;
     double diam;
} ctrs[NCTRS]={
       300,  500,  250,
      -300, 1200,  500,
      -700, -200,  350,
      1000, -750,  400,
       800,  600,  300
};

#define NBALLS 3
static struct ball {
     double x;
     double y;
     double z;
     double lowthr;
     double hithr;
     double inradsq;
     double outradsq;
     double inradm10sq;
     double outradp10sq;
     double inrad;
     double outrad;
} balls[NBALLS];

#define NLINES 3
static struct line {
     double x;
     double y;
     double z;
} lines[NLINES]={
//     -483,    -276,       -176,
//      900,   -1100,        100,
//     -750,    -650,       -750,
//      120,    -807,        307,
//   -2500,     3110,       -4110,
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

double dss;
int sn;
double picsc;
int xchunk,ychunk;

int qty1,qty2,qty3;

char *outfn;

#define RGB(r,g,b) ((long)(((char)(r)|((int)(g)<<8))|(((long)(b))<<16)))

int nwide,nhigh;
int xpcs,ypcs;
int fineres,stayfine;

void   srand(unsigned seed);
int    rand(void);

void            mkfile(int xstart,int ystart);
struct rgbtrip *pic(double x,double y);
void            prepic(void);
int             space(double x,double y,double z);
void            zercol(double ctrdist);
void            addcol(int i,double intensity);
double          funval(double x,double y,double z);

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
          for (i=xstart ; i < xstart+xchunk ; i+=sn) {
               trip=pic(i*picsc-22.,j*picsc);
               fputc(trip->blue,fp);
               fputc(trip->green,fp);
               fputc(trip->red,fp);
          }
          printf("              done: %d%%\r",(int)(100-(j-ystart)*100L/ychunk));
     }
     fclose(fp);
}

void
prepic(void)
{
     int i,maxsiz2;
     struct ball *balptr;

     srand(17);
     for (i=0,balptr=balls ; i < NBALLS ; i++,balptr++) {
          balptr->x=rand()%1280-640;
          balptr->y=rand()%1024-512;
          balptr->z=rand()%800+100;
          balptr->lowthr=(rand()%1000)/-1000.;
//        balptr->hithr=(rand()%1000)/1000.;
          balptr->hithr=balptr->lowthr+.3;
          maxsiz2=(500-abs(balptr->z-500.))/2;
          balptr->outrad=(rand()%maxsiz2)+maxsiz2;
//        balptr->inrad=(rand()%(int)balptr->outrad/2)+balptr->outrad/2-10.;
          balptr->inrad=balptr->outrad-20;
          balptr->outradsq=balptr->outrad*balptr->outrad;
          balptr->inradsq=balptr->inrad*balptr->inrad;
          balptr->outradp10sq=(balptr->outrad+10)*(balptr->outrad+10);
          balptr->inradm10sq=(balptr->inrad-10)*(balptr->inrad-10);
          fprintf(stdout,"%02d. x=%5.0f y=%5.0f z=%5.0f r=%5.0f\n",i,
               (float)balptr->x,(float)balptr->y,(float)balptr->z,
               (float)balptr->outrad);
     }
     dss=nwide*picsc/5.0;
}

static struct rgbtrip retval;

struct rgbtrip *
pic(double x,double y)
{
     double xinc,yinc,orgxinc,orgyinc,z;

     orgxinc=xinc=x/640./6.;
     orgyinc=yinc=y/512./6.;
     for (z=0 ; z < 100. ; x+=xinc,y+=yinc,z+=1.) {
          if (space(x,y,z)) {
               break;
          }
     }
     return(&retval);
}

int
space(double x,double y,double z)
{
     double ctrdist,x2sq,y2sq,z2sq,sumsq,zsq,fval,adder;
     double ctrdist1,ctrdist2,ctrdist3;
     int i;
     struct ball *balptr;

     for (i=0,balptr=balls ; i < NBALLS ; i++,balptr++) {
          x2sq=x-balptr->x;
          y2sq=y-balptr->y;
          z2sq=z-balptr->z;
          sumsq=x2sq*x2sq+y2sq*y2sq+z2sq*z2sq;
          if (sumsq > balptr->outradsq) {
               addcol(7,funval(x,y,z)*.5/(sumsq/balptr->outradsq));
               continue;
          }
          ctrdist=(x2sq+y2sq+z2sq)/balptr->outrad;
          ctrdist=600.-abs(ctrdist)*200.;
          zercol(ctrdist);
          addcol(6,2.);
          return(1);
     }
     if (z > 98.) {
          x+=50*funval2(x,y);
          y+=50*funval2(x,y);
          for (i=0 ; i < NCTRS ; i++) {
               dx=(x-ctrs[i].x);
               dy=(y-ctrs[i].y);
               ds=sqrtl(dx*dx+dy*dy);
               if (ds < ctrs[i].diam) {
                    ctrdist=1.-ds/ctrs[i].diam;
                    addcol(i%6,2.);
                    break;
               }
          }
          return(1);
     }
     return(0);
}

long double
funval2(long double x,long double y)
{
     long double sum,dx,dy,ds;
     int i;

     sum=0;
     for (i=0 ; i < NLINES ; i++) {
          dx=(x-ctrs[i].x);
          dy=(y-ctrs[i].y);
          ds=sqrtl(dx*dx+dy*dy);
          ds=ds/dss;
          sum+=cos(ds);
     }
     return(sum);
}

#define T1 20.
#define T2 62.
#define T3 150.

void
zercol(double ctrdist)
{
     retval.red=0;
     retval.green=0;
     retval.blue=0;
     qty1=(ctrdist < T1 ? 255 : 255.*T1/ctrdist)/2;
     qty2=(ctrdist < T2 ? 255 : 255.*T2/ctrdist)/2;
     qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
}

void
addcol(int i,double intensity)
{
     switch (i) {
     case 0:
          retval.red+=min(24*intensity,255-retval.red);
          retval.green+=min(qty2*intensity,255-retval.green);
          retval.blue+=min(qty3*intensity,255-retval.blue);
          break;
     case 1:
          retval.green+=min(64*intensity,255-retval.green);
          retval.red+=min(128*intensity,255-retval.red);
          retval.blue+=min(qty3*intensity,255-retval.blue);
          break;
     case 2:
          retval.green+=min(16*intensity,255-retval.green);
          retval.blue+=min(16*intensity,255-retval.blue);
          retval.red+=min(qty3*intensity,255-retval.red);
          break;
     case 3:
          retval.green+=min(qty3*intensity,255-retval.green);
          retval.blue+=min(qty3*intensity,255-retval.blue);
          break;
     case 4:
          retval.blue+=min(qty1*intensity,255-retval.blue);
          retval.green+=min(qty2*intensity,255-retval.green);
          retval.red+=min(qty3*intensity,255-retval.red);
          break;
     case 5:
          retval.red+=min(qty1*intensity,255-retval.red);
          retval.green+=min(16*intensity,255-retval.green);
          retval.blue+=min(qty3*intensity,255-retval.blue);
          break;
     case 6:
          retval.red+=min(qty2*intensity,255-retval.red);
          retval.green+=min(qty2*intensity,255-retval.green);
          retval.blue+=min(qty2*intensity,255-retval.blue);
          break;
     case 7:
          retval.blue+=min(24*intensity,255-retval.blue);
          retval.green+=min(qty2*intensity,255-retval.green);
          retval.red+=min(qty3*intensity,255-retval.red);
          break;
     }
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
     return(sum);
}


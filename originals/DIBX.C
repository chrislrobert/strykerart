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

#define NBALLS 15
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
} balls[NBALLS]={
     -125,-155,450,0,0,0,0,0,0,0,145,
     250,-150,200,0,0,0,0,0,0,0,95,
     150,150,250,0,0,0,0,0,0,0,125,
     -225,100,600,0,0,0,0,0,0,0,175
};

#define NSTARS 200
static struct star {
     double x;
     double y;
     double inradsq;
     double outradsq;
     double inrad;
     double outrad;
} stars[NSTARS];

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
     -2700,     3310,       -4110,
     -2900,    -6100,        8600,
     -1600,    -2170,       -2400,
      3900,     5750,         900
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
int fineres,stayfine;

void   srand(unsigned seed);
int    rand(void);

void            mkfile(int xstart,int ystart);
struct rgbtrip *pic(double x,double y);
void            prepic(void);
int             space(double x,double y,double z);
void            zercol(void);
void            addcol(double ctrdist,int i);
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
     struct star *strptr;
     double cand;

     srand(49);
     for (i=0,balptr=balls ; i < NBALLS ; i++,balptr++) {
          if (i >= 4) {
               balptr->x=cos((i-4.)/(NBALLS-4.)*2*3.14159)*500.;
               balptr->y=sin((i-4.)/(NBALLS-4.)*2*3.14159)*400.;
               balptr->z=cos((i-4.)/(NBALLS-4.)*2*3.14159+3.14159/4)*400.+500.;
               balptr->outrad=30;
          }
          balptr->inrad=balptr->outrad-20;
          balptr->outradsq=balptr->outrad*balptr->outrad;
          balptr->inradsq=balptr->inrad*balptr->inrad;
          balptr->outradp10sq=(balptr->outrad+10)*(balptr->outrad+10);
          balptr->inradm10sq=(balptr->inrad-10)*(balptr->inrad-10);
          fprintf(stdout,"%02d. x=%5.0f y=%5.0f z=%5.0f r=%5.0f\n",i,
               (float)balptr->x,(float)balptr->y,(float)balptr->z,
               (float)balptr->outrad);
     }
     dss=nwide*picsc/50.0;
     for (i=0,strptr=stars ; i < NSTARS ; i++,strptr++) {
          strptr->x=rand()%1600-800;
          strptr->y=rand()%1300-650;
          while ((cand=rand()/65536.) < .0003) {
          }
          strptr->outrad=1./sqrtl(cand);
          strptr->inrad=strptr->outrad*.5;
          strptr->outradsq=strptr->outrad*strptr->outrad;
          strptr->inradsq=strptr->inrad*strptr->inrad;
     }
}

static struct rgbtrip retval;

struct rgbtrip *
pic(double x,double y)
{
     double xinc,yinc,orgxinc,orgyinc,z;

     y+=25;
     orgxinc=xinc=x/640./6.*10.;
     orgyinc=yinc=y/512./6.*10.;
     z=0;
     while (1) {
          fineres=0;
          for ( ; z < 1000. ; x+=xinc,y+=yinc,z+=10.) {
               if (space(x,y,z)) {
                    break;
               }
          }
          fineres=110;
          stayfine=1;
          x-=xinc;
          y-=yinc;
          z-=10.;
          xinc/=40.;
          yinc/=40.;
          for ( ; stayfine ; x+=xinc,y+=yinc,z+=.25) {
               if (space(x,y,z)) {
                    return(&retval);
               }
          }
          xinc=orgxinc;
          yinc=orgyinc;
          x+=xinc;
          y+=yinc;
          z+=10.;
     }
}

int
space(double x,double y,double z)
{
     double ctrdist,x2sq,y2sq,z2sq,sumsq,zsq,fval,adder,fv;
     double ctrdist1,ctrdist2,ctrdist3;
     double xv,yv,zv;
     int i;
     struct ball *balptr;

#define T1 15.
#define T2 50.
#define T3 150.
#define WAVY 55.
#define DQ 0.000001

     stayfine=0;
     xv=x+WAVY*funval(x,y,z);
     yv=y+WAVY*funval(xv,y,z);
     zv=z+WAVY*funval(xv,yv,z);
     for (i=0,balptr=balls ; i < NBALLS ; i++,balptr++) {
          x2sq=xv-balptr->x;
          if (abs(x2sq) > balptr->outrad+10) {
               continue;
          }
          y2sq=yv-balptr->y;
          if (abs(y2sq) > balptr->outrad+10) {
               continue;
          }
          z2sq=zv-balptr->z;
          if (abs(z2sq) > balptr->outrad+10) {
               continue;
          }
          sumsq=x2sq*x2sq+y2sq*y2sq+z2sq*z2sq;
          if (sumsq > balptr->outradp10sq) {
               continue;
          }
          if (!fineres) {
               return(1);
          }
          stayfine=1;
          fineres=1;
          if (sumsq < balptr->outradsq) {
               xv=x+DQ+WAVY*funval(x+DQ,y,z);
               yv=y+WAVY*funval(xv,y,z);
               zv=z+WAVY*funval(xv,yv,z);
               x2sq=xv-balptr->x;
               y2sq=yv-balptr->y;
               z2sq=zv-balptr->z;
               ctrdist1=sumsq-x2sq*x2sq-y2sq*y2sq-z2sq*z2sq;
               xv=x+WAVY*funval(x,y+DQ,z);
               yv=y+DQ+WAVY*funval(xv,y+DQ,z);
               zv=z+WAVY*funval(xv,yv,z);
               x2sq=xv-balptr->x;
               y2sq=yv-balptr->y;
               z2sq=zv-balptr->z;
               ctrdist2=sumsq-x2sq*x2sq-y2sq*y2sq-z2sq*z2sq;
               xv=x+WAVY*funval(x,y,z+DQ);
               yv=y+WAVY*funval(xv,y,z+DQ);
               zv=z+DQ+WAVY*funval(xv,yv,z+DQ);
               x2sq=xv-balptr->x;
               y2sq=yv-balptr->y;
               z2sq=zv-balptr->z;
               ctrdist3=sumsq-x2sq*x2sq-y2sq*y2sq-z2sq*z2sq;
               if (i < 4) {
                    ctrdist=(ctrdist1+ctrdist2+ctrdist3)/DQ;
                    ctrdist=abs(ctrdist)*.4;
                    zercol();
                    addcol(ctrdist,i%2);
                    addcol(ctrdist,i&2);
                    return(1);
               }
               else {
                    fval=sqrtl(ctrdist1*ctrdist1+ctrdist2*ctrdist2+ctrdist3*ctrdist3);
                    if (fval > 0) {
                         ctrdist1/=fval;
                         ctrdist2/=fval;
                         ctrdist3/=fval;
                    }
                    ctrdist=(ctrdist1+ctrdist2+ctrdist3);
                    ctrdist=390.-abs(ctrdist)*200.;
                    zercol();
                    addcol(ctrdist,3);
                    addcol(ctrdist,3);
                    return(1);
               }
          }
     }
     if (z > 998.) {
          zercol();
          for (i=0 ; i < NSTARS ; i++) {
               x2sq=x-stars[i].x;
               y2sq=y-stars[i].y;
               sumsq=x2sq*x2sq+y2sq*y2sq;
               if (sumsq < stars[i].outradsq) {
                    ctrdist=x2sq*y2sq*(sqrtl(sumsq)-stars[i].inrad)/stars[i].inrad*30.;
                    ctrdist=abs(ctrdist);
                    addcol(ctrdist,4);
                    addcol(ctrdist,4);
               }
          }
          return(1);
     }
     if (!stayfine) {
          if (fineres != 0) {
               --fineres;
               stayfine=1;
          }
     }
     return(0);
}

void
zercol(void)
{
     retval.red=0;
     retval.green=0;
     retval.blue=0;
}

void
addcol(double ctrdist,int i)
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
          retval.blue+=qty1;
          retval.green+=qty2/2;
          retval.red+=qty3;
          break;
     case 2:
          qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
          retval.green+=qty3;
          retval.red+=qty3;
          break;
     case 3:
          qty1=(ctrdist < T1 ? 255 : 255.*T1/ctrdist)/2;
          qty2=(ctrdist < T2 ? 255 : 255.*T2/ctrdist)/2;
          qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
          retval.red+=qty1;
          retval.blue+=qty2;
          retval.green+=qty3;
          break;
     case 4:
          qty1=(ctrdist < T1 ? 255 : 255.*T1/ctrdist)/2;
          qty2=(ctrdist < T2 ? 255 : 255.*T2/ctrdist)/2;
          qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
          retval.red+=min(qty1,255-retval.red);
          retval.green+=min(qty2,255-retval.green);
          retval.blue+=min(qty3,255-retval.blue);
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
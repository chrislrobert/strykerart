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

#define NBALLS 10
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

     srand(15);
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
     dss=nwide*picsc/50.0;
     balls[1].y-=45;
     balls[5].z-=40;
}

static struct rgbtrip retval;

struct rgbtrip *
pic(double x,double y)
{
     double xinc,yinc,orgxinc,orgyinc,z;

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
          xinc/=100.;
          yinc/=100.;
          for ( ; stayfine ; x+=xinc,y+=yinc,z+=.1) {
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
     double ctrdist,x2sq,y2sq,z2sq,sumsq,zsq,fval,adder;
     double ctrdist1,ctrdist2,ctrdist3;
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
     stayfine=0;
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
          sumsq=x2sq*x2sq+y2sq*y2sq+z2sq*z2sq;
          if (sumsq > balptr->outradp10sq || sumsq < balptr->inradm10sq) {
               continue;
          }
          if (!fineres) {
               return(1);
          }
          stayfine=1;
          fineres=1;
          if ((i&1) && sumsq < balptr->inradsq) {
               ctrdist=(x2sq+y2sq+z2sq)/balptr->inrad;
               ctrdist=500.-abs(ctrdist)*200.;
               zercol();
               addcol(ctrdist,(i/2+NBALLS)%6);
               addcol(ctrdist,(i/2+NBALLS)%5);
               return(1);
          }
          else if (sumsq < balptr->outradsq && sumsq > balptr->inradsq) {
               adder=i*100.;
               fval=funval(x+adder,y+adder,z);
               ctrdist=(sqrt(sumsq)-balptr->inrad)/
                       (balptr->outrad-balptr->inrad);
               if (fval < balptr->hithr && fval > balptr->lowthr) {
                    ctrdist*=500.;
                    if (i == 7) {
                         i+=NBALLS+NBALLS+2;
                    }
                    else if (i == 6) {
                         i+=NBALLS;
                    }
                    zercol();
                    addcol(ctrdist,i%6);
                    addcol(ctrdist,i%5);
                    return(1);
               }
          }
     }
     if (z > 998.) {
          ctrdist=(x-300)*y*.05;
          ctrdist=abs(ctrdist);
          zercol();
          addcol(ctrdist,0);
          addcol(ctrdist,0);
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
          retval.red+=16;
          retval.blue+=qty3;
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
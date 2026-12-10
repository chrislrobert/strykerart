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
 
#define NLINES 8
static struct line {
     long double x;
     long double y;
} lines[NLINES]={
     -3830,    -1760,
      8100,   -10000,
     -7600,    -7200,
      2300,    -7090,
     -5100,     9120,
      3300,     4510,
      -500,     3360,
      7580,      240
};
 
#define NBALLS 19
static struct ball {
     long double x;
     long double y;
     long double diam;
} balls[NBALLS]={
     160,      160,     190,
     370,      320,     110,
     0,        0,       600,
     -200,     200,      60,
     -50,      350,     200,
     30,       -50,      90,
     -330,     200,      80,
     100,      -270,     60,
     -435,     380,     100,
     250,      -300,    130,
     -320,     -400,     70,
     300,      -75,     150,
     -430,     -280,    120,
     -120,     -230,    180,
     220,      420,      70,
     400,      100,      65,
     500,      50,       55,
     535,      0,        50,
     0,        0,       600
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
 
struct rgbquad {
     char blue;
     char green;
     char red;
     char reserved;
} rgbquad;
 
long double maxval,minval;
long double dss,sc;
int sn;
long double mul=1.07;
long double xoff,yoff;
long double mdist,scaler;
long double picsc;
int xchunk,ychunk;
int balln;
 
char *outfn;
 
#define NCOLORS 216
#define RGB(r,g,b) ((long)(((char)(r)|((int)(g)<<8))|(((long)(b))<<16)))
 
int nwide,nhigh;
int xpcs,ypcs;
 
void   srand(unsigned seed);
int    rand(void);
 
void   mkfile(int xstart,int ystart);
struct rgbquad *colmap(int scalar);
char   pic(long double x,long double y);
void   prepic(void);
long double funval(long double x,long double y);
 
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
     dibhdr.offbits=sizeof(dibhdr)+NCOLORS*sizeof(rgbquad);
     dibhdr.size=dibhdr.offbits+xchunk/sn*ychunk/sn;
 
     dibhdr.bisize=40;
     dibhdr.width=xchunk/sn;
     dibhdr.height=ychunk/sn;
     dibhdr.planes=1;
     dibhdr.bitcount=8;
     dibhdr.clrused=NCOLORS;
 
     fwrite(&dibhdr,1,sizeof(struct dibhdr),fp);
     for (i=0 ; i < NCOLORS ; i++) {
          fwrite(colmap(i),1,sizeof(struct rgbquad),fp);
     }
     for (j=ystart+ychunk-1 ; j >= ystart ; j-=sn) {
          for (i=xstart ; i < xstart+xchunk ; i+=sn) {
               fputc(pic(i*picsc,j*picsc),fp);
          }
     }
     fclose(fp);
}
 
long double thresh,mdist;
 
void
prepic(void)
{
     long double x,y;
     long double val;
     long double psn;
     int i;
 
     maxval=-32000;
     minval=32000;
     dss=nwide*picsc/75.0;
     psn=(sn > 4 ? sn : 4);
     xoff=nwide*picsc/2.0;
     yoff=nhigh*picsc/2.0;
     mdist=sqrtl(xoff*xoff+yoff*yoff);
 
     for (x=-nwide/2 ; x < nwide/2 ; x+=psn) {
          for (y=-nhigh/2 ; y < nhigh/2 ; y+=psn) {
               val=funval(x*picsc,y*picsc);
               if (val > maxval) {
                    maxval=val;
               }
               else if (val < minval) {
                    minval=val;
               }
          }
     }
     scaler=326/(maxval-minval);
     thresh=maxval/6.0;
}
 
/* for "chunky" blowups (above 1280x1024), change the params in the        */
/*    following definition (and the prototype above) to int or unsigned    */
 
char
pic(long double x,long double y)
{
     long double val,dx,dy,ds,ox,oy,dx2,dy2,ds2;
     int cidx;
     int i;
#define PI2 (3.141592654/2)
 
     ox=x;
     oy=y;
     for (i=0 ; i < NBALLS ; i++) {
          dx=(x-balls[i].x);
          dy=(y-balls[i].y);
          ds=sqrtl(dx*dx+dy*dy);
          if (ds < balls[i].diam) {
               ds=ds/balls[i].diam;
               mul=(ds == 0 ? 1 : (PI2-atan2l(sqrtl(1.0-ds*ds),ds))/ds);
               mul*=23.0/sqrtl(balls[i].diam);
               if (i == NBALLS-1) {
                    mul*=2;
                    dx2=(x-(balls[i].x+balls[i].diam*0.2));
                    dy2=(y-(balls[i].y+balls[i].diam*0.2));
               }
               else {
                    dx2=(x-(balls[i].x-balls[i].diam*0.2));
                    dy2=(y-(balls[i].y-balls[i].diam*0.2));
               }
               ds2=sqrtl(dx2*dx2+dy2*dy2)/(balls[i].diam*1.3);
               ds2=cos(ds2*PI2);
               val=funval(balls[i].x+dx*mul,balls[i].y+dy*mul);
               val=abs(val);
               if (val < thresh) {
                    cidx=(val/thresh*ds2+(1-ds2))*(SREG-1)+((i+3)%(NREG-1)+1)*SREG;
                    break;
               }
               if (!(i == 2 || i == NBALLS-1)) {
                    if (1-ds2 > .9999) {
                         ds2=.0001;
                    }
                    if (i < 9) {
                         cidx=SREG*(((i+5)%5)+(rand()&1)+1-ds2);
                    }
                    else {
                         cidx=SREG*(((i+5)%5)+1-ds2);
                    }
                    break;
               }
          }
     }
     if (i == NBALLS) {
          ds=sqrtl(ox*ox+oy*oy);
          cidx=(ds/mdist)*(SREG-1);
     }
     return((char)cidx);
}
 
long double
funval(long double x,long double y)
{
     long double sum,dx,dy,ds;
     int i;
 
     sum=0;
     for (i=0 ; i < NLINES ; i++) {
          dx=(x-lines[i].x);
          dy=(y-lines[i].y);
          ds=sqrtl(dx*dx+dy*dy);
          ds=ds/dss;
          sum+=cos(ds);
     }
     return(sum);
}
 
struct rgbquad *
colmap(int scalar)
{
     int region;
     long double ovalue,value,nvalue,qvalue;
     static struct rgbquad retval;
 
     region=scalar/SREG;
     ovalue=((SREG-1-scalar%SREG)*255)/SREG;
     qvalue=(ovalue < 128 ? 0 : sin((ovalue-128)/128.0*PI2)*140.0);
 
     value=sin(ovalue/255.0*3.141592654/2.0)*255;
//     nvalue=255-value;
 
     switch (region) {
     case 0:
          retval.red  =qvalue;
          retval.green=qvalue;
          retval.blue =value;
          break;
     case 1:
          retval.red  =value;
          retval.green=value/8;
          retval.blue =(value < 192 ? value : 256+128-value);
          break;
     case 2:
          retval.red  =value;
          retval.green=value*2.0/3.0;
          retval.blue =qvalue;
          break;
     case 3:
          retval.red  =value;
          retval.green=value;
          retval.blue =qvalue;
          break;
     case 4:
          retval.red  =qvalue;
          retval.green=value;
          retval.blue =value;
          break;
     case 5:
          retval.red  =qvalue;
          retval.green=63+ovalue*192.0/255.0;
          retval.blue =qvalue;
          break;
     }
     return(&retval);
}
 

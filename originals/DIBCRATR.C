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
      200,  500,
     -200, 1000,
     -300,  200,
     -400,  650,
      100,  250,
     1250, 1800,
      600, 2000,
    -1800, 2500
};

#define NBALLS 20
static struct ball {
     long double x;
     long double y;
     long double diam;
} balls[NBALLS+1];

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
long double xoff,yoff;
long double mdist;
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
     for (j=0 ; j < nhigh ; j+=ychunk) {
          for (i=0 ; i < nwide ; i+=xchunk) {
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

void
prepic(void)
{
     long double x,y;
     long double val;
     long double anum;
     long double mnum;
     int i;

     srand(4);
     anum=100.0;
     mnum=400.0;
     for (i=0 ; i < NBALLS ; i++) {
          balls[i].x=rand()%1280;
          balls[i].y=rand()%1024;
          balls[i].diam=rand()%(int)((1024-balls[i].y+anum)*mnum/1024);
     }
     maxval=-32000;
     minval=32000;
     dss=nwide*picsc/75.0;
     xoff=nwide*picsc/2.0;
     yoff=nhigh*picsc/2.0;
     mdist=sqrtl(xoff*xoff+yoff*yoff);
}

/* for "chunky" blowups (above 1280x1024), change the params in the        */
/*    following definition (and the prototype above) to int or unsigned    */

char
pic(long double x,long double y)
{
     long double val,dx,dy,ds;
     int cidx;
     int i;
     long double v,dvdx,dvdy,dvdz,scaler,dotprod;
     long double mul;

     if (sqrtl((10000-y)*(10000-y)+(x-1080)*(x-1080)) < 10000-525) {
          mul=(150./(520./(1024.-y)-1.))/(1024.-y);
          y*=mul;
          x=(x-640)*mul;
          v=funval(x,y);
          dvdx=(v-funval(x-0.00000001,y))/0.00000001;
          dvdy=(v-funval(x,y-0.00000001))/0.00000001;
          scaler=sqrtl(dvdx*dvdx+dvdy*dvdy+1.);
          dvdx/=scaler;
          dvdy/=scaler;
          dvdz=1./scaler;
          dotprod=dvdx*.5+dvdy*.5+dvdz*.7071068;
          return(dotprod < 0. ? 0 : dotprod*(SREG-1));
     }
     return(SREG);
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
          sum+=(ds == 0. ? 1 : sin(ds)/ds);
     }
     return(sum*100.);
}

struct rgbquad *
colmap(int scalar)
{
     int region;
     long double value;
     static struct rgbquad retval;

     region=scalar/SREG;
     value=(scalar%SREG)*255./SREG;
     switch (region) {
     case 0:
          retval.red  =value;
          retval.green=0;
          retval.blue =(255-value)/4;
          break;
     case 1:
          retval.red  =value;
          retval.green=value;
          retval.blue =0;
          break;
     case 2:
          retval.red  =0;
          retval.green=value;
          retval.blue =0;
          break;
     case 3:
          retval.red  =0;
          retval.green=value;
          retval.blue =value;
          break;
     case 4:
          retval.red  =0;
          retval.green=0;
          retval.blue =value;
          break;
     case 5:
          retval.red  =value;
          retval.green=0;
          retval.blue =value;
          break;
     }
     return(&retval);
}


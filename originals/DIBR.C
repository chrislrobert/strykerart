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

#define NREG 4
#define SREG (216/NREG)

#define NLINES 8
static struct line {
     long double x;
     long double y;
} lines[NLINES]={
     12483,     3276,
      4900,   -21100,
     -4900,    51100,
    -17120,    -8807,
      2500,    -3911,
     -1220,    32450,
      -450,    -6337,
      3758,       25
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

long double thresh,mdist;

void
prepic(void)
{
     long double x,y;
     long double val;
     long double psn;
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
     psn=(sn > 4 ? sn : 4);
     xoff=nwide*picsc/2.0;
     yoff=nhigh*picsc/2.0;
     mdist=sqrtl(xoff*xoff+yoff*yoff);

     for (x=0 ; x < nwide ; x+=psn) {
          for (y=0 ; y < nhigh ; y+=psn) {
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
     thresh=maxval/8.0;
}

/* for "chunky" blowups (above 1280x1024), change the params in the        */
/*    following definition (and the prototype above) to int or unsigned    */

char
pic(long double x,long double y)
{
     long double val,dx,dy,ds;
     int cidx;
     int i;
     long double v,dvdx,dvdy,absdxdy,absdydx,qty;
     long double orgx,orgy,mul;

     orgx=x;
     orgy=y;
     x+=1;
//   mul=(x/3000.0);   // +.2)/.2;
     mul=(250./(1300./x-1.))/x;
     y=(y-512)*mul;
     x=x*mul;
     v=funval(x,y);
     dvdx=(v-funval(x-0.00000001,y))/0.00000001;
     dvdy=(v-funval(x,y-0.00000001))/0.00000001;
     absdxdy=(dvdy == 0. ? 100000. : abs(dvdx/dvdy));
     absdydx=(dvdx == 0. ? 100000. : abs(dvdy/dvdx));
     qty=sqrtl(dvdx*dvdx+dvdy*dvdy);

     if (qty < 0.05) {
          if (absdxdy < 0.3 && 0.03-absdxdy/10 > 0.05-qty) {
               cidx=absdxdy/0.3*(SREG-1)+SREG;
          }
          else if (absdydx < 0.3 && 0.03-absdydx/10 > 0.05-qty) {
               cidx=absdydx/0.3*(SREG-1)+SREG;
          }
          else {
               cidx=qty/0.05*(SREG-1);
          }
     }
     else if (absdxdy < 0.3) {
          cidx=absdxdy/0.3*(SREG-1)+SREG;
     }
     else if (absdydx < 0.3) {
          cidx=absdydx/0.3*(SREG-1)+SREG;
     }
     else {
          dx=(orgx*(orgx+500.0)/500.0-1280/2);
          dy=(orgy*(orgx+500.0)/500.0-1024/2);
          ds=sqrtl(dx*dx+dy*dy);
          cidx=((int)(ds/mdist*(SREG-1)+2*SREG)%(216/2))+(216/2);
          if (cidx >= (NREG-1)*SREG) {
               cidx=SREG-1;
          }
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
     int region,ovalue,value;
     static struct rgbquad retval;

     region=scalar/SREG;
     ovalue=255-((SREG-1-scalar%SREG)*255)/SREG;

//   value=sin(ovalue/255.0*3.141592654/2.0)*255;
     value=(int)sqrtl(255.*255.-(double)ovalue*(double)ovalue);

     switch (region) {
     case 0:
          retval.red  =value;
          retval.green=value;
          retval.blue =0;
          break;
     case 1:
          retval.red  =value;
          retval.green=0;
          retval.blue =value;
          break;
     case 2:
          retval.red  =value;
          retval.green=0;
          retval.blue =0;
          break;
     case 3:
          retval.red  =0;
          retval.green=0;
          retval.blue =value;
          break;
     }
     return(&retval);
}


/***************************************************************************/
/*                                                                         */
/*   DIB.C                                                                 */
/*                                                                         */
/*   Copyright (C) 1993 Tim Stryker              All rights reserved.      */
/*                                                                         */
/*   This program outputs DIB (BMP) files for use as Windows wallpaper,    */
/*   canvases, etc.  Command format is:                                    */
/*                                                                         */
/*        DIB scale [nwide  nhigh [xpcs ypcs]]                             */
/*                                                                         */
/*            scale is an integer: 1 for full size, 10 for 1/10 size, etc. */
/*            nwide is the number of pixels wide (default: 1280)           */
/*            nhigh is the number of pixels high (default: 1024)           */
/*            xpcs is the horizontal piece-count (default: 1)              */
/*            ypcs is the vertical piece-count (default: 1)                */
/*                                                                         */
/*   The output file is CARPET.BMP, or if xpcs and/or ypcs are greater     */
/*   than 1, CARPETA1.BMP, CARPETA2.BMP,... CARPETB1.BMP,... etc.          */
/*   The color patterns and equations generating a particular image are    */
/*   intended to be set by tinkering with this source code.                */
/*                                                                         */
/*                                                - T. Stryker 10/22/93    */
/*                                                                         */
/***************************************************************************/
 
#include "stdio.h"
#include "string.h"
#include "math.h"
 
#define NREG 4
#define SREG (216/NREG)
 
#define NLINES 5
static struct line {
     long double x;
     long double y;
} lines[NLINES]={
      4830,    -2760,
     11800,     5330,
     -9000,   -11000,
     -4200,     8070,
       500,    -9110
};
 
#define NBALLS 300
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
 
     nwide=1280;
     nhigh=1024;
     xpcs=1;
     ypcs=1;
     switch (argc) {
     default:
          printf("Command format: DIB scale [nwide  nhigh [xpcs ypcs]]\n");
          printf("      defaults:            1280   1024   1    1");
          exit(1);
     case 6:
          ypcs=atoi(argv[5]);
          xpcs=atoi(argv[4]);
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
 
     strcpy(fs,"carpet");
     if (xpcs > 1 || ypcs > 1) {
          sprintf(&fs[6],"%c%c",'a'+ystart/ychunk,'1'+xstart/xchunk);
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
     long double psn;
     long double anum;
     long double mnum;
     int i;
 
     srand(3);
     anum=10.0;
     mnum=140.0;
     for (i=0 ; i < NBALLS ; i++) {
          balls[i].x=rand()%1280;
          balls[i].y=rand()%1024;
          balls[i].diam=rand()%(int)((1280-balls[i].y+anum)*mnum/1280);
     }
     maxval=-32000;
     minval=32000;
     dss=nwide*picsc/150.0;
     psn=(sn > 4 ? sn : 4);
     xoff=nwide*picsc/2.0;
     yoff=nhigh*picsc/2.0;
 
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
}
 
/* for "chunky" blowups (above 1280x1024), change the params in the        */
/*    following definition (and the prototype above) to int or unsigned    */
 
char
pic(long double x,long double y)
{
     long double val,dx,dy,ds;
     int cidx;
     int i;
 
     if ((val=funval(x,y)) == 0) {
          dx=(x-(balls[balln].x-balls[balln].diam*0.2));
          dy=(y-(balls[balln].y-balls[balln].diam*0.2));
          ds=sqrtl(dx*dx+dy*dy)/(balls[balln].diam*1.3);
          return(SREG*(3+ds));
     }
     ds=300.0*(1280.0-y)/1280.0;
//   cidx=(int)fabsl((val-minval)*scaler*.2)%327;
     cidx=(int)(fabsl((val-minval)*scaler*.2-161.0)+ds)%162;
     return((char)cidx);
}
 
long double
funval(long double x,long double y)
{
     long double sum,dx,dy,ds;
     int i;
 
     for (i=0 ; i < NBALLS ; i++) {
          dx=(x-balls[i].x);
          dy=(y-balls[i].y);
          ds=sqrtl(dx*dx+dy*dy);
          if (ds < balls[i].diam) {
               balln=i;
               return(0);
          }
     }
     sum=0;
     for (i=0 ; i < NLINES ; i++) {
          dx=(x-lines[i].x);
          dy=(y-lines[i].y);
          ds=sqrtl(dx*dx+dy*dy);
          ds=ds/dss;
          sum+=(ds == 0 ? 1 : sin(ds)/ds);
     }
     sum=(sum < 0 ? -sqrtl(-sum) : sqrtl(sum));
     return(sum);
}
 
struct rgbquad *
colmap(int scalar)
{
     int region;
     long double value,nvalue,svalue,snvalue;
     static struct rgbquad retval;
 
     region=scalar/SREG;
     value=((SREG-1-scalar%SREG)*255)/SREG+1;
     nvalue=255-value;
 
     svalue=sin(value/255.0*3.141592654/2.0)*255;
     snvalue=sin(nvalue/255.0*3.141592654/2.0)*255;
 
     switch (region) {
     case 0:
          retval.red  =snvalue;
          retval.green=(snvalue+8)/16;
          retval.blue =(snvalue+8)/16;
          break;
     case 1:
          retval.red  =nvalue;
          retval.green=nvalue;
          retval.blue =0;
          break;
     case 2:
          retval.red  =nvalue;
          retval.green=0;
          retval.blue =nvalue;
          break;
     case 3:
          retval.red  =svalue/4;
          retval.green=svalue/2;
          retval.blue =128+svalue/2;
          break;
     }
     return(&retval);
}
 

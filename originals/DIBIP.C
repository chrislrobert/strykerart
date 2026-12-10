/***************************************************************************/
/*                                                                         */
/*   DIB.C                                                                 */
/*                                                                         */
/*   Copyright (C) 1993 Tim Stryker              All rights reserved.      */
/*                                                                         */
/*   This program outputs DIB (BMP) files for use as Windows wallpaper,    */
/*   canvases, etc.  Command format is:                                    */
/*                                                                         */
/*        DIB scale [nwide  nhigh [filespec]]                              */
/*                                                                         */
/*            scale is an integer: 1 for full size, 10 for 1/10 size, etc. */
/*            nwide is the number of pixels wide (default: 1280)           */
/*            nhigh is the number of pixels high (default: 1024)           */
/*            filespec is the output filespec (default: CARPET.BMP)        */
/*                                                                         */
/*   The color patterns and equations generating a particular image are    */
/*   intended to be set by tinkering with this source code.                */
/*                                                                         */
/*                                                - T. Stryker 10/22/93    */
/*                                                                         */
/***************************************************************************/
 
#include "stdio.h"
#include "math.h"
 
#define NREG 4
#define SREG (216/NREG)
 
double sqrti[10]={2,1.414,1.7,2,2.25,1,1,1.4,2,1.7};
 
#define NLINES 10
static struct line {
     long double x;
     long double y;
} lines[NLINES]={
     -184,      396,
      -254,   -215,
      240,     -330,
       302,    230,
       165,     550,
     -270,      -380,
       240,    -180,
      340,       220,
      -180,     310,
      -190,   -175
};
 
#define NBALLS 6
static struct ball {
     long double x;
     long double y;
} balls[NBALLS]={
       400,     400,
      1080,    900,
       800,    500,
      900,      1100,
       950,    100,
     -100,     -150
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
long double xoff,yoff;
long double mdist,scaler;
long double picsc;
 
#define NCOLORS 216
#define RGB(r,g,b) ((long)(((char)(r)|((int)(g)<<8))|(((long)(b))<<16)))
 
int nwide,nhigh;
 
struct rgbquad *colmap(int scalar);
char   pic(long double x,long double y);
void   prepic(void);
long double funval(long double x,long double y);
 
void exit(int exicod);
int  atoi(char *stg);
 
void
main(int argc,char *argv[])
{
     FILE *fp;
     int i,j;
     char *outfn;
 
     outfn="carpet.bmp";
     nwide=1280;
     nhigh=1024;
     switch (argc) {
     case 0:
     case 1:
     case 3:
          printf("Command format: DIB scale [nwide  nhigh [outfn]]\n");
          printf("      defaults:            1280   1024   carpet.bmp");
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
     if ((fp=fopen(outfn,"wb")) == NULL) {
          printf("Error: can't open '%s' for output",outfn);
          exit(2);
     }
 
     dibhdr.type='BM';
     dibhdr.offbits=sizeof(dibhdr)+NCOLORS*sizeof(rgbquad);
     dibhdr.size=dibhdr.offbits+nwide/sn*nhigh/sn;
 
     dibhdr.bisize=40;
     dibhdr.width=nwide/sn;
     dibhdr.height=nhigh/sn;
     dibhdr.planes=1;
     dibhdr.bitcount=8;
     dibhdr.clrused=NCOLORS;
 
     fwrite(&dibhdr,1,sizeof(struct dibhdr),fp);
     for (i=0 ; i < NCOLORS ; i++) {
          fwrite(colmap(i),1,sizeof(struct rgbquad),fp);
     }
     prepic();
     for (j=nhigh-1 ; j >= 0 ; j-=sn) {
          for (i=0 ; i < nwide ; i+=sn) {
               fputc(pic(i*picsc,j*picsc),fp);
          }
     }
     fclose(fp);
}
 
void
prepic(void)
{
     int x,y,psn;
     long double val;
 
     maxval=-32000;
     minval=32000;
     dss=nwide*picsc/100.0;
     sc=10;
     psn=(sn > 4 ? sn : 4);
     xoff=nwide*picsc/2.0;
     yoff=nhigh*picsc/2.0;
     mdist=sqrt(xoff*xoff+yoff*yoff)/162/1.5;
 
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
 
char
pic(long double x,long double y)
{
     long double val,dx,dy,ds;
     int cidx;
     int i;
 
     if ((val=funval(x,y)) == 0) {
          for (i=0 ; i < NBALLS ; i++) {
               dx=(x-balls[i].x);
               dy=(y-balls[i].y);
               ds=sqrtl(dx*dx+dy*dy);
               if (ds < sqrti[i]*100) {
                    dx=(x-(balls[i].x-sqrti[i]*20));
                    dy=(y-(balls[i].y-sqrti[i]*20));
                    ds=sqrtl(dx*dx+dy*dy)/(sqrti[i]*130);
                    return(SREG*(3+ds));
               }
          }
     }
     dx=(x-xoff);
     dy=(y-yoff);
     ds=sqrtl(dx*dx+dy*dy)/mdist;
     val=fabsl((val-minval)*scaler);
     cidx=(int)(fabsl(val-161.0)+ds)%162;
     return((char)cidx);
}
 
struct rgbquad *
colmap(int scalar)
{
     int region;
     long double ovalue,value,nvalue;
     static struct rgbquad retval;
 
     region=scalar/SREG;
     ovalue=((SREG-1-scalar%SREG)*255)/SREG;
//   nvalue=((scalar%SREG)*255)/SREG;
     value=sin(ovalue/255.0*3.141592654/2.0)*255;
     switch (region) {
     case 0:
          retval.red  =value/2;
          retval.green=(value+2)/4;
          retval.blue =128+value/2;
          break;
     case 1:
          retval.red  =(ovalue+2)/4;
          retval.green=ovalue;
          retval.blue =ovalue;
          break;
     case 2:
          retval.red  =ovalue;
          retval.green=(ovalue+2)/4;
          retval.blue =ovalue;
          break;
     case 3:
          retval.red  =128+value/2;
          retval.green=(ovalue < 64 ? 0 : sin((ovalue-64)/192.0*3.141592654/2.0)*192);
          retval.blue =(value+2)/4;
          break;
     }
     return(&retval);
}
 
long double
funval(long double x,long double y)
{
     long double sum,dx,dy,ds;
     int i;
 
     sum=0;
     for (i=0 ; i < NBALLS ; i++) {
          dx=(x-balls[i].x);
          dy=(y-balls[i].y);
          ds=sqrtl(dx*dx+dy*dy);
          if (ds < sqrti[i]*100) {
               return(0);
          }
          ds=ds/dss;
          sum=sum+(ds == 0 ? 1 : sin(ds)/ds);
     }
     return(sum);
}
 

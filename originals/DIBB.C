#include "stdio.h"
#include "math.h"
 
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
     picsc=1280.0/nwide;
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
     int x,y;
     long double val,psn;
 
     maxval=-32000;
     minval=32000;
     dss=nwide*picsc/20.0;
     sc=10;
     psn=(sn > 4 ? sn : 4);
     xoff=nwide*picsc/2.0-1;
     yoff=nhigh*picsc/2.0+1.4;
     mdist=sqrt(xoff*xoff+yoff*yoff)/216/2;
 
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
     scaler=430/(maxval-minval);
}
 
char
pic(long double x,long double y)
{
     long double dx,dy,ds,val;
     int cidx;
 
     dx=(x-xoff);
     dy=(y-yoff);
     ds=sqrtl(dx*dx+dy*dy)/mdist;
//   cidx=(int)fabsl((funval(x,y)-minval)*scaler)%431;
//   cidx=(int)(abs(cidx-215)+ds)%216;
 
     val=fabsl((funval(x,y)-minval)*scaler);
     cidx=(int)(fabsl(val-215.0)+ds)%216;
 
     return((char)cidx);
}
 
long double
funval(long double x,long double y)
{
     long double sum,dx,dy,ds;
     int i;
 
#define NLINES 10
     static struct line {
          long double x;
          long double y;
     } lines[NLINES]={
           184, 704,
           824, 888,
           72,  488,
           640, 64,
           1008,152,
           1080,808,
           336, 968,
           96,  152,
           1104,416,
           304, 112
     };
 
     sum=0;
     for (i=0 ; i < NLINES ; i++) {
          dx=(x-(lines[i].x-xoff)*sc);
          dy=(y-(lines[i].y-yoff)*sc);
          ds=sqrtl(dx*dx+dy*dy)/dss;
          sum=sum+(ds == 0 ? 1 : sin(ds)/ds);
     }
     return(sum);
}
 
struct rgbquad *
colmap(int scalar)
{
     int region,value,svalue,qvalue;
     static struct rgbquad retval;
 
#define NREG 4
#define SREG (216/NREG)
 
     region=scalar/SREG;
     value=((SREG-1-scalar%SREG)*255)/SREG+3;
     svalue=sin(value/255.0*3.141592654/2.0)*255;
     qvalue=(value < 255 ? 0 : sin((value)/255.0*3.141592654/2.0)*127.0);
     switch (region) {
     case 0:
          retval.red  =qvalue;
          retval.green=qvalue;
          retval.blue =128+svalue/2;
          break;
     case 1:
          retval.red  =value;
          retval.green=qvalue/3;
          retval.blue =value;
          break;
     case 2:
          retval.red  =svalue;
          retval.green=qvalue/4;
          retval.blue =qvalue/4;
          break;
     case 3:
          retval.red  =255;
          retval.green=value*2.0/3.0;
          retval.blue =0;
          break;
     }
     return(&retval);
}
 

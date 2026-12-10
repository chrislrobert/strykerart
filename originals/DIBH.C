#include "stdio.h"
#include "math.h"
 
#define NREG 3
#define SREG (216/NREG)
 
double sqrti[10]={1,1.414,1.7,2,2.25,2.5,1,1.4,2,1.7};
 
#define NLINES 10
static struct line {
     long double x;
     long double y;
} lines[NLINES]={
      184,      496,
       254,    215,
      1222,     767,
       302,    800,
      550,      112,
       1380,    970,
      1080,    900,
       800,    500,
      900,      1100,
       950,    100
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
 
#define NCOLORS 216
#define RGB(r,g,b) ((long)(((char)(r)|((int)(g)<<8))|(((long)(b))<<16)))
 
int nwide,nhigh;
 
struct rgbquad *colmap(int scalar);
char   pic(unsigned x,unsigned y);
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
     nwide=4096;
     nhigh=3277;
     switch (argc) {
     case 0:
     case 1:
     case 3:
          printf("Command format: DIB scale [nwide  nhigh [outfn]]\n");
          printf("      defaults:            4096   3277   carpet.bmp");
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
     prepic();
     for (j=nhigh-1 ; j >= 0 ; j-=sn) {
          for (i=0 ; i < nwide ; i+=sn) {
               fputc(pic(i,j),fp);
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
     dss=nwide/80.0;
     sc=1;
     psn=(sn > 4 ? sn : 4);
     xoff=nwide/2.0;
     yoff=nhigh/2.0;
     mdist=sqrt(xoff*xoff+yoff*yoff)/216/0.3;
 
     for (x=0 ; x < nwide ; x+=psn) {
          for (y=0 ; y < nhigh ; y+=psn) {
               val=funval(x,y);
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
pic(unsigned x,unsigned y)
{
     long double val,dx,dy,ds;
     int cidx;
     int i;
 
     if ((val=funval(x,y)) == 0) {
          for (i=0 ; i < NLINES ; i++) {
               dx=(x-lines[i].x*sc);
               dy=(y-lines[i].y*sc);
               ds=sqrtl(dx*dx+dy*dy);
               if (ds < sqrti[i]*100) {
                    dx=(x-(lines[i].x-sqrti[i]*33)*sc);
                    dy=(y-(lines[i].y-sqrti[i]*33)*sc);
                    ds=sqrtl(dx*dx+dy*dy)/(sqrti[i]*150*sc);
                    return(SREG*((i+1)%NREG+ds));
               }
          }
     }
     dx=(x-xoff);
     dy=(y-yoff);
     ds=sqrtl(dx*dx+dy*dy)/mdist;
     cidx=(int)fabsl((val-minval)*scaler)%431;
     cidx=(int)(abs(cidx-215)+ds)%216;
     return((char)cidx);
}
 
struct rgbquad *
colmap(int scalar)
{
     int region,value,nvalue;
     static struct rgbquad retval;
 
     region=scalar/SREG;
     value=((SREG-1-scalar%SREG)*255)/SREG+3;
//   value=((scalar%SREG)*255)/SREG;
     switch (region) {
     case 0:
          retval.red  =0;
          retval.green=0;
          retval.blue =value;
          break;
     case 1:
          retval.red  =0    ;
          retval.green=value;
          retval.blue =value;
          break;
     case 2:
          retval.red  =value/2;
          retval.green=value;
          retval.blue =0    ;
          break;
     case 3:
          retval.red  =255;
          retval.green=value/2;
          retval.blue =127+value/2;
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
     for (i=0 ; i < NLINES ; i++) {
          dx=(x-lines[i].x*sc);
          dy=(y-lines[i].y*sc);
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
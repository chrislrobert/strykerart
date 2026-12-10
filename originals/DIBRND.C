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

void   srand(unsigned seed);
int    rand(void);

void   mkfile(int xstart,int ystart);
struct rgbquad *colmap(int scalar);
char   pic(int x,int y);
void   prepic(void);
long double funval(long double x,long double y);

void exit(int exicod);
int  atoi(char *stg);
char *spr(char *ctlstg,...);

void
main(int argc,char *argv[])
{
     FILE *fp;
     int i,j;

     outfn="carpet";
     nwide=1280;
     nhigh=1024;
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
     srand(49);
     prepic();
     if ((fp=fopen(spr("%s.bmp",outfn),"wb")) == NULL) {
          printf("Error: can't open '%s' for output",spr("%s.bmp",outfn));
          exit(2);
     }

     dibhdr.type='BM';
     dibhdr.offbits=sizeof(dibhdr)+NCOLORS*sizeof(rgbquad);
     dibhdr.size=dibhdr.offbits+xchunk/sn*ychunk/sn;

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
     for (j=nhigh-1 ; j >= 0 ; j-=1) {
          for (i=0 ; i < nwide ; i+=1) {
               fputc(pic(i,j),fp);
          }
     }
     fclose(fp);
}

void
prepic(void)
{
}

char
pic(int x,int y)
{
     static int count=0;
     static char repstf[641];
     int i;

     (void)y;
     if (x == 0) {
          count=++count%2;
          if (count == 1) {
               for (i=0 ; i < sizeof(repstf) ; i++) {
                    repstf[i]=rand()%NREG;
               }
          }
     }
     return(repstf[(x/2)%sizeof(repstf)]);
}

struct rgbquad *
colmap(int scalar)
{
     int region;
     long double value;
     static struct rgbquad retval;

     region=scalar%NREG;
     value=scalar*256.0/216.0;
     switch (region) {
     case 0:
          retval.red  =value;
          retval.green=255;
          retval.blue =255;
          break;
     case 1:
          retval.red  =0;
          retval.green=255-value;
          retval.blue =value;
          break;
     case 2:
          retval.red  =0;
          retval.green=value;
          retval.blue =255-value;
          break;
     case 3:
          retval.red  =0;
          retval.green=value;
          retval.blue =value;
          break;
     }
     return(&retval);
}


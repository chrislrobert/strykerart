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

#define NCTRS 30
#define N2USE 5
static struct ctr {
     double x;
     double y;
     double diam;
} ctrs[NCTRS];

#define NCIRCS 5
static struct circ {
     double x;
     double y;
} circs[NCIRCS]={
     -300,-150,
        0,-150,
      300,-150,
     -150, 150,
      150, 150
};
#define CIRCRAD 200.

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
};

#define T1 20.
#define T2 62.
#define T3 150.

double dss,dss2;
int sn;
double picsc;
int xchunk,ychunk;

int qty1,qty2,qty3;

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
void            zercol(double ctrdist);
void            addcol(int i,double intensity);
double          funval(double x,double y,double z);
double          funval2(double x,double y);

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
               trip=pic(i*picsc,j*picsc);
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
     int i;

     srand(17); //16
     for (i=0 ; i < NCTRS ; i++) {
          ctrs[i].x=rand()%1280-640;
          ctrs[i].y=rand()%1024-512;
          ctrs[i].diam=rand()%200+50;
     }
     dss2=nwide*picsc/50.0;
     dss=nwide*picsc/100.0;
}

static struct rgbtrip retval;

struct rgbtrip *
pic(double x,double y)
{
     double xinc,yinc,z;

     xinc=x/640./3.0/6.;
     yinc=y/512./3.0/6.;
     retval.red=0;
     retval.green=0;
     retval.blue=0;
     for (z=0 ; z < 100. ; x+=xinc,y+=yinc,z+=.5) {
          if (space(x,y,z)) {
               break;
          }
     }
     return(&retval);
}

int
space(double x,double y,double z)
{
     double ctrdist;
     double dx,dy,ds;
     int i;

     (void)z;

     for (i=0 ; i < NCIRCS ; i++) {
          dx=(x-circs[i].x);
          dy=(y-circs[i].y);
          ds=sqrt(dx*dx+dy*dy);
          ctrdist=abs(ds-CIRCRAD)*15.;
          qty1=(ctrdist < T1 ? 255 : 255.*T1/ctrdist)/2;
          qty2=(ctrdist < T2 ? 255 : 255.*T2/ctrdist)/2;
          qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
          addcol(7,1.5);
     }
     x+=50*funval2(x,y);
     y+=50*funval2(x,y);
     for (i=0 ; i < NCTRS ; i++) {
          dx=(x-ctrs[i].x);
          dy=(y-ctrs[i].y);
          ds=sqrt(dx*dx+dy*dy);
          if (ds < ctrs[i].diam) {
               ctrdist=(ds/ctrs[i].diam)*500.;
               qty1=(ctrdist < T1 ? 255 : 255.*T1/ctrdist)/2;
               qty2=(ctrdist < T2 ? 255 : 255.*T2/ctrdist)/2;
               qty3=(ctrdist < T3 ? 255 : 255.*T3/ctrdist)/2;
               addcol(i%6,2.);
               break;
          }
     }
     return(1);
}

double
funval2(double x,double y)
{
     double sum,dx,dy,ds;
     int i;

     sum=0;
     for (i=0 ; i < N2USE ; i++) {
          dx=(x-ctrs[i].x);
          dy=(y-ctrs[i].y);
          ds=sqrt(dx*dx+dy*dy);
          ds=ds/dss2;
          sum+=cos(ds);
     }
     return(sum);
}

void
addcol(int i,double intensity)
{
     switch (i) {
     case 0:
          retval.red+=min(24*intensity,255-retval.red);
          retval.green+=min(qty2*intensity,255-retval.green);
          retval.blue+=min(qty3*intensity,255-retval.blue);
          break;
     case 1:
          retval.green+=min(16*intensity,255-retval.green);
          retval.red+=min(16*intensity,255-retval.red);
          retval.blue+=min(qty3*intensity,255-retval.blue);
          break;
     case 2:
          retval.green+=min(16*intensity,255-retval.green);
          retval.blue+=min(qty3*intensity,255-retval.blue);
          retval.red+=min(qty3*intensity,255-retval.red);
          break;
     case 3:
          retval.green+=min(qty3*intensity,255-retval.green);
          retval.blue+=min(qty2*intensity,255-retval.blue);
          break;
     case 4:
          retval.blue+=min(qty1*intensity,255-retval.blue);
          retval.green+=min(qty2*intensity,255-retval.green);
          retval.red+=min(qty3*intensity,255-retval.red);
          break;
     case 5:
          retval.red+=min(qty1*intensity,255-retval.red);
          retval.green+=min(16*intensity,255-retval.green);
          retval.blue+=min(qty3*intensity,255-retval.blue);
          break;
     case 6:
          retval.red+=min(qty2*intensity,255-retval.red);
          retval.green+=min(qty2*intensity,255-retval.green);
          retval.blue+=min(qty2*intensity,255-retval.blue);
          break;
     case 7:
          retval.blue+=min(qty1*intensity,255-retval.blue);
          retval.green+=min(qty2*intensity,255-retval.green);
          retval.red+=min(qty3*intensity,255-retval.red);
          break;
     }
}


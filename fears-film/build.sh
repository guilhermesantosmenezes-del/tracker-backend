#!/usr/bin/env bash
# PARANOIA — Fears Grow Old with the Heart · teaser 9:16, look 16mm (ref: pin "workshop" teaser)
set -euo pipefail
cd "$(dirname "$0")"
U=${RAW:-/root/.claude/uploads/9905521e-32dd-5928-86b0-94cdee37ecd0}
V45=$U/1a5bce08-IMG_1745.mov; V46=$U/900be1b4-IMG_1746.mov; V48=$U/0b94227d-IMG_1748.mov; V49=$U/8b98081b-IMG_1749.mov
FONT=/usr/share/fonts/truetype/freefont/FreeMono.ttf
W=1080; H=1920; R=24; S=out/seg; mkdir -p $S
FIT="scale=$W:$H:force_original_aspect_ratio=increase,crop=$W:$H,fps=$R,setsar=1,format=yuv420p"
clip(){ ffmpeg -v error -y -ss $3 -t $4 -i "$2" -an -vf "$FIT${5:+,$5}" -r $R -c:v libx264 -crf 14 -preset fast $S/$1.mp4; }
still(){ n=$(python3 -c "print(round($3*$R))"); ffmpeg -v error -y -loop 1 -t $3 -i "$2" -an -vf "scale=2160:3840:force_original_aspect_ratio=increase,crop=2160:3840,zoompan=z='1+0.07*on/$n':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=${W}x$H:fps=$R,setsar=1,format=yuv420p" -frames:v $n -r $R -c:v libx264 -crf 14 -preset fast $S/$1.mp4; }
card(){ ffmpeg -v error -y -f lavfi -i "color=c=0x0b0a09:s=${W}x$H:r=$R:d=$2" -i assets/logo.png -filter_complex "[1]scale=520:-1,format=rgba,colorchannelmixer=aa=0.92[l];[0][l]overlay=(W-w)/2:(H-h)/2,fade=in:st=0:d=0.5,fade=out:st=$(python3 -c "print($2-0.4)"):d=0.4,format=yuv420p" -t $2 -c:v libx264 -crf 14 $S/$1.mp4; }

card  00 1.6
clip  01 $V46 0.4  1.7                 # camiseta pendurada, costas (lanterna)
clip  02 $V48 4.0  1.5                 # peito, close no print
clip  03 $V45 1.0  2.0                 # fumaça
clip  04 $V49 2.0  1.4                 # manga: BAD VIBEEES
clip  05 $V46 12.9 1.6                 # print das costas, close
clip  06 $V45 8.2  1.8                 # cigarro
still 07 assets/stories-1.png 1.8      # ensaio: costas
clip  08 $V46 8.4  1.4                 # plano aberto, cadeira e bambu
still 09 assets/stories-2.png 1.8      # ensaio: retrato
still 10 assets/stories-3.png 2.4      # arte
card  11 1.6

ls $S/*.mp4 | sed "s/^/file '/;s/$/'/;s#file 'out/#file '#" > out/list.txt
ffmpeg -v error -y -f concat -safe 0 -i out/list.txt -c copy out/edit.mp4

cap(){ printf "drawtext=fontfile=$FONT:text='%s':fontsize=38:fontcolor=0xF2EEE6:line_spacing=6:x=(w-text_w)/2:y=h*0.79:shadowcolor=black@0.55:shadowx=1:shadowy=1:enable='between(t,%s,%s)'" "$1" "$2" "$3"; }
CAPS="$(cap 'so, this is fears grow old with the heart' 1.9 4.6),$(cap 'the light stays on' 5.0 6.6),$(cap 'even when the fear gets older' 6.8 8.6),$(cap 'grey ink, black cotton' 9.0 12.3),$(cap 'bad vibeees, every day' 12.6 16.8),$(cap 'paranoia' 17.2 18.9)"

GRADE="format=gbrp,split[a][b];\
[b]curves=all='0/0 0.72/0 1/1',gblur=sigma=28,colorchannelmixer=rr=1:gg=0.32:bb=0.12[h];\
[a][h]blend=all_mode=screen:all_opacity=0.33,\
curves=r='0/0.01 0.22/0.15 0.6/0.58 1/0.97':g='0/0.005 0.22/0.13 0.6/0.52 1/0.91':b='0/0.01 0.22/0.1 0.6/0.43 1/0.8',\
eq=saturation=0.92:gamma=0.86:brightness='-0.03+0.012*random(0)':eval=frame,\
gblur=sigma=0.9,noise=alls=16:allf=t+u,vignette=angle=PI/4.2,$CAPS,format=yuv420p"

DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 out/edit.mp4)
ffmpeg -v error -y -i out/edit.mp4 -i assets/projector.wav -filter_complex "[0:v]$GRADE[v];[1:a]atrim=0:$DUR,volume=0.55,afade=in:d=0.6,afade=out:st=$(python3 -c "print($DUR-1)"):d=1[a]" \
  -map "[v]" -map "[a]" -c:v libx264 -crf 17 -preset slow -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart out/paranoia-fears-grow-old.mp4
echo done $DUR

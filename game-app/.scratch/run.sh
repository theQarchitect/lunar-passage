#!/bin/zsh
pkill -f "node .scratch/" ; sleep 0.5
cd /Users/q/code/lunar-passage/game-app
nohup node .scratch/"$@" > /tmp/o.txt 2>&1 < /dev/null &!
echo started "$@"

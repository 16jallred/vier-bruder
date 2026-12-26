set -e
mkdir -p out
RT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys; r=[x for x in json.load(sys.stdin)['runtimes'] if x['platform']=='iOS' and x['isAvailable']]; r.sort(key=lambda x:[int(v) for v in x['version'].split('.')]); print(r[-1]['identifier'], r[-1]['version'])")
ID=${RT% *}; export IOS=${RT#* }
UD=$(xcrun simctl list devices available -j | python3 -c "
import json,sys
d=json.load(sys.stdin)['devices'].get('$ID',[])
p=[x for x in d if x['name'] in ('iPhone 17','iPhone 16','iPhone 16e','iPhone 17e')] or [x for x in d if x['name'].startswith('iPhone')]
print(p[0]['udid'], p[0]['name'])")
export UDID=${UD%% *} DEV="${UD#* }"
echo "RESULT device $DEV iOS $IOS"
xcrun simctl boot "$UDID" || true
xcrun simctl bootstatus "$UDID" -b | tail -1
npx appium --log-level error --relaxed-security > appium.log 2>&1 &
sleep 8
node play.mjs || { echo "RESULT play failed"; tail -40 appium.log; exit 1; }

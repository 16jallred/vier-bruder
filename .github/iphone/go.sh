set -e
mkdir -p out
RT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys; r=[x for x in json.load(sys.stdin)['runtimes'] if x['platform']=='iOS' and x['isAvailable']]; r.sort(key=lambda x:[int(v) for v in x['version'].split('.')]); print(r[-1]['identifier'], r[-1]['version'])")
ID=${RT% *}; export IOS=${RT#* }
xcrun simctl list devices available | grep -qF "$WANT (" || xcrun simctl create "$WANT" "$WANT" "$ID"
UD=$(xcrun simctl list devices available -j | python3 -c "
import json,sys,os
d=json.load(sys.stdin)['devices'].get('$ID',[])
p=[x for x in d if x['name'] in (os.environ.get('WANT','iPhone 17'),)] or [x for x in d if x['name'].startswith('iPhone')]
print(p[0]['udid'], p[0]['name'])")
export UDID=${UD%% *} DEV="${UD#* }"
echo "RESULT device $DEV iOS $IOS"
xcrun simctl boot "$UDID" || true
xcrun simctl bootstatus "$UDID" -b | tail -1
npx appium --log-level error --relaxed-security > appium.log 2>&1 &
for i in $(seq 1 90); do curl -sf http://127.0.0.1:4723/status >/dev/null && break; sleep 1; done; echo "driver up after $i s"
node play.mjs || { echo "RESULT play failed"; tail -40 appium.log; exit 1; }

# 발걸음 이야기 영어 사전 만들기: en_text.json + 아래 html·정규식 → public/i18n_en.js
import json, os, sys
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(os.path.dirname(here))
text = json.load(open(os.path.join(here, "en_text.json"), encoding="utf-8"))
text.update({"오늘": "End of", "마무리": "day", "글로": "Write", "남기기": "it", "다른": "Another", "질문": "question"})
html = {
 '여행하며 보고 느낀 것을 <b>말로</b> 남기면,<br>나중에 <b>책</b>과 <b>영상</b>이 됩니다.': 'Speak what you see and feel as you travel,<br>and later it becomes a <b>book</b> and a <b>video</b>.',
 '「처음 시작하기」에서 이름을 넣으면 <b>나만의 번호</b>(숫자 8자리)가 나옵니다': 'Enter your name in “Get started” and you get <b>your own number</b> (8 digits)',
 '그 번호를 <b>수첩에 적어</b> 두세요': '<b>Write that number down</b> in your notebook',
 '이 번호가 <b>나만의 열쇠</b>입니다.<br>꼭 <b>수첩에 적어</b> 두세요.': 'This number is <b>your own key</b>.<br>Be sure to <b>write it in your notebook</b>.',
 '안 되는 것, 불편한 것, 바라는 것을 <b>말로</b> 하시거나 적어 주세요. 어떤 휴대폰인지와 앱 판 번호는 저절로 함께 보내집니다.': "Tell us what doesn't work, what's inconvenient, or what you'd like — <b>by voice</b> or in writing. Your phone model and app version are sent automatically.",
 '📱 크롬 오른쪽 위 <b>⋮ → 홈 화면에 추가</b>를 하면 앱처럼 쓸 수 있어요.': '📱 In Chrome, tap <b>⋮ → Add to Home screen</b> at the top right to use it like an app.',
 '📱 아이폰: 사파리 아래 <b>공유(□↑) → 홈 화면에 추가</b>를 하면 앱처럼 쓸 수 있어요.': '📱 iPhone: in Safari, tap <b>Share (□↑) → Add to Home Screen</b> at the bottom to use it like an app.',
 '아이폰: 인쇄 창 위의 <b>공유(□↑) → 「파일에 저장」</b>을 누르면 PDF가 됩니다.<br>인쇄 창이 안 열리면 사파리에서 같은 주소를 열어 해 보세요.': "iPhone: in the print window, tap <b>Share (□↑) → “Save to Files”</b> to get a PDF.<br>If the print window doesn't open, try the same address in Safari.",
}
# 숫자·이름이 들어가는 문장 (앞에서부터 처음 맞는 것)
re_ = [
 (r'^「(.+)」 이야기 (\d+)개로 만든 책$', 'A book of $2 stories from “$1”'),
 (r'^이야기 (\d+)개 · 사진 (\d+)장$', '$1 stories · $2 photos'),
 (r'^이야기 (\d+)$', '$1 stories'), (r'^사진 (\d+)장$', '$1 photos'), (r'^장소 (\d+)곳$', '$1 places'), (r'^목소리 (\d+)분$', '$1 min of voice'),
 (r'^만드는 중… (\d+)% \(화면을 켜 두세요\)$', 'Making… $1% (keep the screen on)'),
 (r'^만드는 중… \(영상 길이 (\d+)초만큼 걸려요\. 화면을 켜 두세요\)$', 'Making… (takes about $1 seconds. Keep the screen on)'),
 (r'^다 만들었어요 ✔ \((\d+)초 · (.+)\)$', 'Done ✔ ($1 s · $2)'),
 (r'^위치 저장됨 · (\d+)초$', 'Location saved · $1 s'), (r'^위치 없음 · (\d+)초$', 'No location · $1 s'),
 (r'^듣기 \((\d+)초\)$', 'Listen ($1 s)'),
 (r'^(.+)님, 반갑습니다$', 'Welcome, $1'),
 (r'^\((.+)님으로\)$', '(as $1)'),
 (r'^(.+) 님의 번호$', "$1's number"),
 (r'^(.+?)님 · (.+)$', '$1 · $2'),
 (r'^지금 여행: (.+) · (\d+)일째$', 'Current trip: $1 · day $2'),
 (r'^일기 · 곧 시작: (.+) \((.+)부터\)$', 'Diary · Coming up: $1 (from $2)'),
 (r'^곧 시작: (.+) \((.+)부터\)$', 'Coming up: $1 (from $2)'),
 (r'^일기: (.+)$', 'Diary: $1'), (r'^지난 여행: (.+)$', 'Past trip: $1'),
 (r'^(\d+)일째$', 'Day $1'),
 (r'^여행이 아닌 날 · (\d+)일 기록$', 'Non-trip days · $1 days recorded'),
 (r'^휴대폰에만 있는 기록 (\d+)개 — 인터넷이 되면 저절로 올라갑니다\.$', '$1 record(s) only on this phone — they upload automatically when online.'),
 (r'^사진 (\d+)장은 와이파이에 연결되면 올라갑니다\.$', '$1 photo(s) will upload when connected to Wi-Fi.'),
 (r'^책 미리보기 · (\d+)쪽$', 'Book preview · $1 pages'),
 (r'^「(.+)」 여행을 시작했어요 ✔$', 'Trip “$1” started ✔'),
 (r'^「(.+)」 책으로 옮겼어요$', 'Moved to “$1”'),
 (r'^(\d+)개를 옮겼어요 ✔$', 'Moved $1 ✔'),
 (r'^「(.+)」 여행을 오늘\((.+)\)로 끝낼까요\?$', 'End the trip “$1” today ($2)?'),
 (r'^(.+) ~ (.+) 사이에 「일상」에 들어간 이야기가 (\d+)개 있습니다\.$', 'There are $3 stories in Everyday between $1 and $2.'),
 (r'^「(.+)」 책으로 옮길까요\?$', 'Move them to “$1”?'),
 (r'^「(.+)」 책을 지울까요\?$', 'Delete the book “$1”?'),
 (r'^「(.+)」 여행이 아직 계속되나요\?$', 'Is the trip “$1” still going?'),
 (r'^마지막 이야기: (.+)$', 'Last story: $1'),
 (r'^(.+) ~ 진행 중$', '$1 ~ ongoing'),
 (r'^고른 것: 사진 (\d+)장 · 동영상 (\d+)개$', 'Chosen: $1 photos · $2 videos'),
 (r'^「(.+)」 책의 영상$', 'Video of “$1”'),
 (r'^· 오늘 가입 (\d+)명 \(하루 최대 15명, 한 인터넷에서 3명\)$', '· $1 signed up today (max 15 a day, 3 per internet connection)'),
 (r'^켜짐 · 오늘 가입 (\d+)명$', 'On · $1 signed up today'),
 (r'^사진은 이야기마다 6장까지라 (\d+)장만 넣었어요\.$', 'Only $1 added — up to 6 photos per story.'),
 (r'^(\d+)장을 아직 불러오지 못했어요\. \(인터넷을 확인해 주세요\)$', "$1 photo(s) haven't loaded yet. (Please check the internet)"),
 (r'^그래도 지금 PDF로 만들까요\?$', 'Make the PDF anyway?'),
 (r'^글로 바꾸지 못했어요: (.+)$', "Couldn't turn into text: $1"),
 (r'^만들지 못했어요: (.+)$', "Couldn't make it: $1"),
 (r'^불러오지 못했어요: (.+)$', "Couldn't load: $1"),
 (r'^영어로 옮기는 중… (\d+)/(\d+)$', 'Translating into English… $1/$2'),
 (r'^영어로 옮기지 못했어요: (.+)$', "Couldn't translate into English: $1"),
 (r'^들어가지 못했어요\. 번호 화면에서 (.+)를 넣어 주세요\.$', "Couldn't sign in. Please enter $1 on the number screen."),
 (r'^사진은 이야기마다 (\d+)장까지입니다\.$', 'Up to $1 photos per story.'),
 (r'^받아쓰기에 실패했습니다\. \((.*)\)$', 'Speech-to-text failed. ($1)'),
 (r'^번역하지 못했습니다\. \((.*)\)$', 'Translation failed. ($1)'),
 (r'^서버 오류: (.+)$', 'Server error: $1'),
 (r'^오류 (\d+)$', 'Error $1'),
 (r'^앱 버전: (\S+) \((\d+)판 · .+\)$', 'App version: $1 (edition $2)'),
 (r'^(\d+)판$', 'v$1'),
 (r'^(.+) \(([^()]+~)\)$', '$1 ($2)'),
]
js = "// 자동으로 만든 파일 — _개발도구/i18n/build.py 로 다시 만듭니다\nwindow.I18N_EN = " + json.dumps({"text": text, "html": html, "attr": {}}, ensure_ascii=False, indent=0) + ";\n"
js += "window.I18N_EN.re = [\n" + ",\n".join("  [new RegExp(%s), %s]" % (json.dumps(a, ensure_ascii=False), json.dumps(b, ensure_ascii=False)) for a, b in re_) + "\n];\n"
open(os.path.join(root, "public", "i18n_en.js"), "w", encoding="utf-8").write(js)
print("text", len(text), "html", len(html), "re", len(re_))

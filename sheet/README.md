# sheet

엑셀처럼 보이는 취향표. 주소: https://minnie5040.github.io/weekly-notes/sheet/
빌드 과정이 없다. js를 고치면 `index.html`의 `?v=` 숫자를 올린다.

- `index.html`: 화면과 디자인. `app.js`: 표, 편집, 저장(IndexedDB), PNG.
- `data.js`: 작품과 캐릭터 검색(AniList, Fandom, TVMaze, Wikidata).
- `names.js`: 한국 공식 이름표. 자동 이름이 틀리면 여기에 `일본어 이름 한국 이름`을 더하고 `app.js`의 `NAMES`와 `list5` 숫자를 올린다.
- `net.js`: 함께 만들기. 공개 MQTT 중계 서버로 암호화해 주고받는다. `../mqtt.min.js`를 같이 쓴다.
- `cut.js`: 누끼. onnx-community/anime-seg-ONNX 모델을 브라우저에서 실행한다.
- 제목이 업무 문서처럼 보이고, 사진은 올려놓을 때만 보이는 모습을 유지한다.

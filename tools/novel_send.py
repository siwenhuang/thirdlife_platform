#!/usr/bin/env python3
"""把核心 novel/ 的章節送到平台（原著小說）。

用法（金鑰放環境變數 TL_NOVEL_KEY，網站預設 https://thirdlifegame.app，可用 TL_SITE 改）：

  # 建立或修改作品（--published 才會出現在小說列表）
  python3 tools/novel_send.py work sword --title 劍是拿來擋的 --intro-file intro.md --published

  # 送稿：一次可以送很多章；預設存成草稿，加 --publish 直接公開
  python3 tools/novel_send.py send sword ../thirdlife_core/novel/vol1/ch0*.md
  python3 tools/novel_send.py send sword ../thirdlife_core/novel/vol1/ch01.md --publish

  # 公開或下架（章號可以寫 1-8,10）
  python3 tools/novel_send.py publish sword 1-8
  python3 tools/novel_send.py unpublish sword 9

  # 看目前的章節
  python3 tools/novel_send.py list sword

原稿要有「## 第N章　章名」那一行；正文從那一行之後開始，一個字都不改。
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request

SITE = os.environ.get("TL_SITE", "https://thirdlifegame.app").rstrip("/")
KEY = os.environ.get("TL_NOVEL_KEY", "")


def call(path, body=None):
    if not KEY:
        sys.exit("請先設定環境變數 TL_NOVEL_KEY（小說金鑰）")
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(SITE + path, data=data, method="GET" if body is None else "POST")
    req.add_header("x-novel-key", KEY)
    if body is not None:
        req.add_header("content-type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read().decode("utf-8")).get("error", "")
        except Exception:
            msg = ""
        sys.exit(f"失敗（{e.code}）：{msg}")


def nos(spec):
    out = []
    for part in spec.split(","):
        part = part.strip()
        if "-" in part:
            a, b = part.split("-")
            out += list(range(int(a), int(b) + 1))
        elif part:
            out.append(int(part))
    return out


def main():
    ap = argparse.ArgumentParser(description="把小說章節送到第三人生平台")
    sub = ap.add_subparsers(dest="cmd", required=True)
    w = sub.add_parser("work")
    w.add_argument("slug")
    w.add_argument("--title")
    w.add_argument("--author")
    w.add_argument("--intro-file")
    w.add_argument("--sort", type=int)
    g = w.add_mutually_exclusive_group()
    g.add_argument("--published", action="store_true")
    g.add_argument("--hidden", action="store_true")
    s = sub.add_parser("send")
    s.add_argument("slug")
    s.add_argument("files", nargs="+")
    s.add_argument("--publish", action="store_true")
    for name in ("publish", "unpublish"):
        p = sub.add_parser(name)
        p.add_argument("slug")
        p.add_argument("nos")
    l = sub.add_parser("list")
    l.add_argument("slug")
    a = ap.parse_args()

    if a.cmd == "work":
        body = {"slug": a.slug}
        if a.title:
            body["title"] = a.title
        if a.author:
            body["author"] = a.author
        if a.intro_file:
            body["intro"] = open(a.intro_file, encoding="utf-8").read()
        if a.sort is not None:
            body["sort"] = a.sort
        if a.published:
            body["published"] = True
        if a.hidden:
            body["published"] = False
        r = call("/api/novel/work", body)["work"]
        print(f"作品《{r['title']}》（{r['slug']}）：{'公開' if r['published'] else '未公開'}")
    elif a.cmd == "send":
        for f in sorted(a.files):
            src = open(f, encoding="utf-8").read()
            body = {"work": a.slug, "src": src}
            if a.publish:
                body["publish"] = True
            c = call("/api/novel/chapter", body)["chapter"]
            print(f"第 {c['no']} 章〈{c['title']}〉 {c['chars']} 字　{'公開' if c['published'] else '草稿'}　← {f}")
    elif a.cmd in ("publish", "unpublish"):
        r = call("/api/novel/publish", {"work": a.slug, "nos": nos(a.nos), "published": a.cmd == "publish"})
        print(("已公開：" if a.cmd == "publish" else "已下架：") + ", ".join(map(str, r["nos"])))
    elif a.cmd == "list":
        r = call(f"/api/novel/list?work={a.slug}")
        print(f"《{r['work']['title']}》{'公開' if r['work']['published'] else '未公開'}")
        for c in r["chapters"]:
            print(f"  {c['no']:>3}  {'公開' if c['published'] else '草稿'}  {c['title']}")


if __name__ == "__main__":
    main()

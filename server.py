#!/usr/bin/env python3
"""换标签：本地服务。只用标准库。运行：python3 server.py，然后打开 http://127.0.0.1:8796/
密钥放在 ~/.config/opencsg/api_key（一行），或环境变量 OPENCSG_API_KEY。不写进代码、日志和页面。"""
import hashlib, json, os, re, sys, time, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
API = os.environ.get("OPENCSG_API_BASE", "https://ai.space.opencsg.com/v1") + "/chat/completions"
MODEL = os.environ.get("OPENCSG_MODEL", "qwen3.7-plus")
PRICE_IN, PRICE_OUT = 4.4, 17.6  # 元/百万 token，2026-12-28 平台标价
KEY_FILE = os.path.expanduser("~/.config/opencsg/api_key")
LOG = os.path.join(HERE, "记录")
STATIC = {"/": ("index.html", "text/html"), "/规则.js": ("规则.js", "text/javascript"), "/样例/样例.js": ("样例/样例.js", "text/javascript")}
MAX_BODY = 16 * 1024 * 1024

PROMPT = """你在抄录一张预包装食品标签。只抄照片里看得清的字，逐字照抄，不改错字、不补全、不推测。看不清或没有的填空字符串或 null。
只输出一个 JSON 对象，不要解释。字段：
name 食品名称；claims 数组，包装上所有宣传语，每条一个元素；ingredients 配料表全文（不含“配料：”）；
allergenNotice 致敏物质提示原文；allergenEmphasis 布尔，配料表里是否有个别配料明显加粗或加下划线；
netContent 净含量；nutritionBasis 营养成分表的计量基准，如“每100克（g）”；
nutrition 对象，键只能是 energy,protein,fat,satfat,transfat,carb,sugar,fiber,sodium，标签上有哪项写哪项，值为 {"v":数字,"nrv":百分号前的数字或null}，能量用 kJ，钠用 mg；
hint 营养成分表下方的提示语；shelfLife 保质期；mfgDate 生产日期原文（例如“见封口处”）；expDate 保质期到期日原文，只写了保质期多少个月的不算到期日，填空；
storage 贮存条件；license 食品生产许可证编号；standard 产品标准代号；producerName、producerAddress、producerContact 生产者名称、地址、联系方式；
imported 布尔，是否进口食品；origin 原产国；importer 进口商名称地址电话；overseasReg 境外生产企业注册编号；liquid 布尔，是否液体。"""


def key():
    k = os.environ.get("OPENCSG_API_KEY", "").strip()
    if not k and os.path.exists(KEY_FILE):
        k = open(KEY_FILE, encoding="utf-8").read().strip()
    return k


def log(name, row):
    os.makedirs(LOG, exist_ok=True)
    with open(os.path.join(LOG, name), "a", encoding="utf-8") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")


def parse_json(text):
    text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.S)
    a, b = text.find("{"), text.rfind("}")
    if a < 0 or b <= a:
        raise ValueError("模型没有返回 JSON")
    d = json.loads(text[a:b + 1])
    if not isinstance(d, dict):
        raise ValueError("模型返回的不是对象")
    return d


def read_label(images):
    k = key()
    if not k:
        return 503, {"error": "还没配置平台密钥，先点“看样例”或手动填写"}
    content = [{"type": "text", "text": PROMPT}] + [{"type": "image_url", "image_url": {"url": u}} for u in images]
    body = json.dumps({"model": MODEL, "messages": [{"role": "user", "content": content}], "temperature": 0, "max_tokens": 4000}).encode()
    req = urllib.request.Request(API, body, {"Content-Type": "application/json", "Authorization": "Bearer " + k})
    t0 = time.time()
    row = {"时间": time.strftime("%Y-%m-%d %H:%M:%S"), "模型": MODEL, "图片数": len(images), "图片指纹": [hashlib.sha256(u.encode()).hexdigest()[:12] for u in images]}
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            res = json.load(r)
        use = res.get("usage") or {}
        i, o = use.get("prompt_tokens") or 0, use.get("completion_tokens") or 0
        row.update({"状态": 200, "秒": round(time.time() - t0, 1), "输入token": i, "输出token": o, "估算元": round(i * PRICE_IN / 1e6 + o * PRICE_OUT / 1e6, 4)})
        data = parse_json(res["choices"][0]["message"]["content"])
        row["结果"] = "成功"
        return 200, {"label": data, "meta": {"model": MODEL, "seconds": row["秒"], "cost": row["估算元"]}}
    except urllib.error.HTTPError as e:
        row.update({"状态": e.code, "秒": round(time.time() - t0, 1), "结果": "平台返回错误"})
        return 502, {"error": "平台返回 %d，%s" % (e.code, "密钥无效或没有权限" if e.code in (401, 403) else "稍后再试")}
    except (OSError, ValueError, KeyError, IndexError, TypeError) as e:
        row.update({"状态": row.get("状态", 0), "秒": round(time.time() - t0, 1), "结果": type(e).__name__})
        return 502, {"error": "没读出来，换张清楚的照片，或手动填写"}
    finally:
        log("调用记录.jsonl", row)


class H(BaseHTTPRequestHandler):
    def send(self, code, body, ctype="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        p = urllib.request.unquote(self.path.split("?")[0])
        if p == "/api/status":
            return self.send(200, {"ready": bool(key()), "model": MODEL})
        if p not in STATIC:
            return self.send(404, {"error": "没有这个页面"})
        name, ctype = STATIC[p]
        self.send(200, open(os.path.join(HERE, name), "rb").read(), ctype)

    def do_POST(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if not 0 < n <= MAX_BODY:
                return self.send(413, {"error": "照片太大，请少传几张"})
            d = json.loads(self.rfile.read(n))
            if not isinstance(d, dict):
                raise ValueError
        except ValueError:
            return self.send(400, {"error": "请求格式不对"})
        if self.path == "/api/read":
            if d.get("consent") is not True:
                return self.send(400, {"error": "请先勾选同意"})
            im = d.get("images")
            if not isinstance(im, list) or not 1 <= len(im) <= 4 or not all(isinstance(u, str) and re.match(r"data:image/(jpeg|png|webp);base64,", u) for u in im):
                return self.send(400, {"error": "请上传 1 到 4 张 JPG 或 PNG 照片"})
            return self.send(*read_label(im))
        if self.path == "/api/lead":
            c = str(d.get("contact") or "").strip()[:80]
            if d.get("consent") is not True:
                return self.send(400, {"error": "请先勾选同意"})
            if len(c) < 5:
                return self.send(400, {"error": "请留微信号或手机号"})
            log("意向.jsonl", {"时间": time.strftime("%Y-%m-%d %H:%M:%S"), "联系方式": c, "标签数": str(d.get("count") or "")[:20], "愿付": str(d.get("price") or "")[:20], "备注": str(d.get("note") or "")[:300]})
            return self.send(200, {"ok": True})
        if self.path == "/api/confirm":
            if d.get("consent") is not True or not re.fullmatch(r"[0-9a-f]{64}", str(d.get("hash") or "")):
                return self.send(400, {"error": "确认没有记下来，再试一次"})
            log("确认记录.jsonl", {"时间": time.strftime("%Y-%m-%d %H:%M:%S"), "标签指纹": d["hash"], "规则版本": str(d.get("rules") or "")[:20], "确认内容": str(d.get("text") or "")[:200]})
            return self.send(200, {"ok": True})
        self.send(404, {"error": "没有这个接口"})

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8796
    print("打开 http://127.0.0.1:%d/  平台密钥：%s" % (port, "已配置" if key() else "没配置"))
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()

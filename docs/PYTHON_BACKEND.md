# 接入后端转换服务（Python / Node，第二阶段）

首期**完全不使用 Python**：图片格式转换全部在前端 Canvas 完成，零服务器成本。
当需要新增 PDF、Office、视频等重型工具时，再把本文件描述的后端接上即可 —— **前端业务代码零改动**。

---

## 一、为什么需要后端

| 场景 | 前端能否完成 | 说明 |
| --- | --- | --- |
| JPG ⇄ PNG、压缩 | ✅ 可以 | Canvas 2D 原生支持（首期已实现） |
| 导出 WEBP | ❌ 不可以 | `wx.canvasToTempFilePath` 的 `fileType` 仅支持 `jpg` / `png`，小程序无前端 WEBP 编码器 |
| PDF ⇄ 图片、Word/Excel/PPT → PDF | ❌ 不可以 | 需要 LibreOffice / pdf 处理库等真实算力 |
| 视频压缩 / 转码 | ❌ 不可以 | 需要 ffmpeg |

---

## 二、架构（已在前端预留好）

```
小程序前端（工具页）
   │  统一调用 utils/request.js#convertFile()
   ▼
config.js → backend.mode
   ├── 'cloud'  → 云函数 convertProxy → 自建 Python 服务（推荐：出口IP固定，可加白名单）
   └── 'python' → 小程序直接上传到自建 Python 服务（需配置合法域名）
   ▼
自建 Python(FastAPI) 服务 → 处理 → 返回结果（fileUrl / fileID）
   ▼
前端自动下载结果到本地临时路径 → 预览 / 保存相册
```

前端已经完成的部分：
- 上传（含进度回调）、结果下载、异常处理、临时文件清理；
- 次数拦截、广告解锁、成功后扣减次数（与本地工具完全同一套逻辑）；
- 进度 UI 与失败提示。

**你只需要：实现后端接口 + 改 3 行配置。**

---

## 三、配置开关（`config.js`）

```js
backend: {
  enable: true,                       // 打开后端转换
  mode: 'cloud',                      // 'cloud' 走云函数代理 | 'python' 直连
  pythonBaseUrl: 'https://api.example.com/api',   // mode=python 时必填
  paths: {
    convert: '/convert',
    taskQuery: '/task',
    fileDownload: '/download'
  },
  timeout: 60 * 1000
}
```

### 方式 A：`mode: 'cloud'`（推荐）

1. 实现 `cloudfunctions/convertProxy/index.js` 中的 `callPythonService`（文件内已写好注释版代码）；
2. 在 `cloudfunctions/convertProxy/package.json` 添加 `axios` 依赖；
3. 上传部署 `convertProxy`。

优点：云函数出口 IP 固定 → Python 服务可做白名单；小程序端只需要配置云环境；CORS/域名问题更少。

### 方式 B：`mode: 'python'`（直连）

1. 把 `pythonBaseUrl` 填成你的服务地址；
2. 在 **微信公众平台 → 开发管理 → 开发设置 → 服务器域名** 中配置：
   - `uploadFile 合法域名`：上传图片/文件的服务域名
   - `downloadFile 合法域名`：下载转换结果的域名
   - `request 合法域名`：任务查询域名（若使用异步任务）

注意：域名必须为 **HTTPS** 且已备案；开发者工具中可临时勾选「不校验合法域名」调试。

---

## 四、接口约定（前端已按此实现，后端照着写即可）

### 1. 同步转换

**请求**：`POST {pythonBaseUrl}/convert`，`multipart/form-data`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `file` | File | 待转换文件（前端固定使用字段名 `file`） |
| `targetFormat` | String | 目标格式：`webp` / `pdf` / `docx` … |
| `sourceFormat` | String | 源格式（扩展名，可能为空） |
| `options` | String | JSON 字符串，如 `{"quality":0.9,"keepOriginalSize":false}` |

**响应**（`Content-Type: application/json`）：

```json
{
  "code": 0,
  "msg": "ok",
  "data": {
    "fileUrl": "https://api.example.com/api/download/abc123.webp"
  }
}
```

- `code === 0` 视为成功；也可以返回 `{"success": true, ...}`；
- 结果字段支持 `fileUrl` / `url` / `downloadUrl` 三种命名；
- `fileUrl` 必须可被 `wx.downloadFile` 直接下载（返回 200 + 文件流）。

### 2. 异步任务（视频等长耗时转换，可选）

**提交**：`POST /convert` 返回 `{"code":0,"data":{"taskId":"..."}}`（不含 `fileUrl`）。
前端会调用 `request.queryTask(taskId)` → `GET /task?taskId=xxx`：

```json
{ "code": 0, "data": { "status": "done", "progress": 100, "fileUrl": "https://..." } }
```

> 前端的异步轮询 UI 尚未内置（首期用不到），需要时在工具页按 `queryTask` 自行轮询即可。

---

## 五、Python(FastAPI) 参考实现（第二阶段参考，非本项目代码）

```python
# main.py —— 参考实现：图片转 WEBP + 演示接口结构
import io
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from PIL import Image

app = FastAPI()

ALLOWED = {"webp", "jpg", "jpeg", "png"}

@app.post("/api/convert")
async def convert(
    file: UploadFile = File(...),
    targetFormat: str = Form(...),
    sourceFormat: str = Form(""),
    options: str = Form("{}"),
):
    target = targetFormat.lower().lstrip(".")
    if target not in ALLOWED:
        raise HTTPException(status_code=400, detail=f"unsupported target: {target}")

    raw = await file.read()

    # 生产环境建议：加大小限制、鉴权签名、任务队列、对象存储
    if len(raw) > 20 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="file too large")

    img = Image.open(io.BytesIO(raw))
    if target in ("jpg", "jpeg") and img.mode in ("RGBA", "P"):
        background = Image.new("RGB", img.size, (255, 255, 255))
        background.paste(img, mask=img.split()[-1] if img.mode == "RGBA" else None)
        img = background

    buf = io.BytesIO()
    img.save(buf, format=target.upper() if target != "jpg" else "JPEG", quality=90)
    buf.seek(0)

    # 简化示例：直接流式返回结果文件
    # 真实项目建议上传到对象存储，返回可下载的 HTTPS 地址
    return StreamingResponse(buf, media_type=f"image/{target}")

@app.get("/api/task")
async def task(taskId: str):
    return JSONResponse({"code": 0, "data": {"status": "done", "progress": 100}})
```

启动：

```bash
pip install fastapi uvicorn pillow python-multipart
uvicorn main:app --host 0.0.0.0 --port 8000
```

> ⚠️ 示例为最小可运行版本，**上线前必须补齐**：
> 1) 接口鉴权（小程序侧签名 / 时间戳 / nonce 防重放）；
> 2) 频率与配额限制（否则会被刷爆算力）；
> 3) 文件大小与类型白名单校验；
> 4) 转换超时与进程隔离（LibreOffice / ffmpeg 建议放独立 worker）；
> 5) 对象存储 + 定时清理临时文件。

---

## 六、接入后前端要改什么？

**只改 `config.js`**：`backend.enable` + `backend.mode`（+ `pythonBaseUrl`）。

工具页代码保持不变，因为它调用的是 `request.convertFile()` 这个统一入口 —— 这正是本项目「预留后端适配位」的意义。

唯一例外：图片转换工具中「WEBP 目标格式」的判断，已经写成：

```js
if (!converter.isNativeFormat(targetFormat) && request.isBackendEnabled()) {
  output = await this.runBackendConvert(targetFormat)   // 自动走后端
}
```

即：一旦打开 `backend.enable`，WEBP 导出会自动生效，无需改一行工具代码。

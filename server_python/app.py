import os
import re
import json
import uuid
import hashlib
import time
import shutil
import zipfile
import tempfile
import threading
import urllib.request
from collections import deque
from flask import Flask, render_template, request, jsonify, send_from_directory, send_file
from werkzeug.utils import secure_filename
import openpyxl

# 加载学习通账号数据



# 在启动时调用



app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 1024 * 1024 * 1024

# ---------- CORS 支持 ----------
@app.after_request
def after_request(response):
    response.headers.add('Access-Control-Allow-Origin', '*')
    response.headers.add('Access-Control-Allow-Headers', 'Content-Type,Authorization')
    response.headers.add('Access-Control-Allow-Methods', 'GET,PUT,POST,DELETE,OPTIONS')
    return response

_APP_DIR = os.path.dirname(os.path.abspath(__file__))
_CONFIG_FILE = os.path.join(_APP_DIR, 'config.json')
_CONFIG_EXAMPLE_FILE = os.path.join(_APP_DIR, 'config.example.json')


def load_server_config():
    for cfg_path in (_CONFIG_FILE, _CONFIG_EXAMPLE_FILE):
        if os.path.exists(cfg_path):
            with open(cfg_path, 'r', encoding='utf-8') as f:
                return json.load(f)
    return {}


_server_cfg = load_server_config()
AVAILABLE_BACKENDS = _server_cfg.get('backends', ['http://127.0.0.1'])

BASE_DIR = _server_cfg.get('data_dir', os.path.join(_APP_DIR, 'data'))
WORK_BASE = os.path.join(BASE_DIR, 'file', 'work')
RESOURCE_BASE = os.path.join(BASE_DIR, 'file', 'resource')
USER_DATA_DIR = os.path.join(BASE_DIR, 'userdata')
AVATAR_DIR = os.path.join(USER_DATA_DIR, 'avatars')
PERMISSIONS_FILE = os.path.join(BASE_DIR, 'file', 'permissions.json')
TOKEN_FILE = os.path.join(USER_DATA_DIR, 'tokens.json')
UPLOAD_RECORDS_FILE = os.path.join(BASE_DIR, 'file', 'upload_records.json')
NOTIFICATION_FILE = os.path.join(USER_DATA_DIR, 'notifications.json')
os.makedirs(USER_DATA_DIR, exist_ok=True)
os.makedirs(AVATAR_DIR, exist_ok=True)
os.makedirs(WORK_BASE, exist_ok=True)
os.makedirs(RESOURCE_BASE, exist_ok=True)

_json_cache = {}
_json_cache_lock = threading.Lock()

def cached_read_json(filepath, default=None):
    with _json_cache_lock:
        entry = _json_cache.get(filepath)
        if entry:
            try:
                cur_mtime = os.path.getmtime(filepath)
                if cur_mtime == entry['mtime']:
                    return entry['data']
            except OSError:
                pass
    if not os.path.exists(filepath):
        return default() if callable(default) else default
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            data = json.load(f)
        mtime = os.path.getmtime(filepath)
        with _json_cache_lock:
            _json_cache[filepath] = {'mtime': mtime, 'data': data}
        return data
    except (json.JSONDecodeError, ValueError):
        return default() if callable(default) else default

def invalidate_cache(filepath):
    with _json_cache_lock:
        _json_cache.pop(filepath, None)

# ---------- 通知队列（程序启动时清空文件）----------
LEARNING_DATA = {}
def load_learning_data():
    xxt_filename = _server_cfg.get('xxt_excel_filename', '')
    excel_path = os.path.join(_APP_DIR, 'file', 'xxt', xxt_filename)
    if not xxt_filename or not os.path.exists(excel_path):
        print(f"学习通数据文件不存在: {excel_path}（请在 config.json 中配置 xxt_excel_filename）")
        return
    try:
        wb = openpyxl.load_workbook(excel_path, data_only=True)
        ws = wb.active
        for row in ws.iter_rows(min_row=2, max_row=44, values_only=True):
            # 假设 E列=账号，F列=姓名，G列=密码
            account = row[4] if row[4] else ''
            name = row[5] if row[5] else ''
            pwd = row[6] if row[6] else _server_cfg.get('xxt_default_password', '')
            if name:
                LEARNING_DATA[str(name)] = {'account': str(account), 'password': str(pwd)}
        print(f"加载学习通数据 {len(LEARNING_DATA)} 条")
    except Exception as e:
        print(f"加载学习通数据失败: {e}")

load_learning_data()
@app.route('/api/get_learning_info', methods=['POST'])
def get_learning_info():
    data = request.get_json()
    real_name = data.get('real_name')
    if not real_name:
        return jsonify({'error': '未提供真实姓名'}), 400
    info = LEARNING_DATA.get(real_name)
    if not info:
        return jsonify({'error': '未找到对应学习通信息'}), 404
    return jsonify({'account': info['account'], 'password': info['password']})

def init_notifications():
    with open(NOTIFICATION_FILE, 'w', encoding='utf-8') as f:
        json.dump({'queue': [], 'counter': 0}, f)
    invalidate_cache(NOTIFICATION_FILE)
    print("[通知] 已清空通知队列文件")
init_notifications()

def load_notifications():
    data = cached_read_json(NOTIFICATION_FILE, default=lambda: {'queue': [], 'counter': 0})
    return deque(data.get('queue', []), maxlen=200), data.get('counter', 0)

def save_notifications(queue, counter):
    with open(NOTIFICATION_FILE, 'w', encoding='utf-8') as f:
        json.dump({'queue': list(queue), 'counter': counter}, f)
    invalidate_cache(NOTIFICATION_FILE)
    print(f"[通知] 保存队列，当前计数: {counter}")

notification_queue, notification_counter = load_notifications()

def push_notification(msg, ntype='', file_path=None):
    global notification_counter
    notification_counter += 1
    entry = {'id': notification_counter, 'msg': msg, 'type': ntype, 'timestamp': time.time()}
    if file_path:
        entry['file_path'] = file_path
    notification_queue.append(entry)
    save_notifications(notification_queue, notification_counter)
    print(f"[通知] 新通知: {msg} (ID: {notification_counter})")

# ---------- 上传记录管理 ----------
def load_upload_records():
    return cached_read_json(UPLOAD_RECORDS_FILE, default=dict)

def save_upload_records(records):
    with open(UPLOAD_RECORDS_FILE, 'w', encoding='utf-8') as f:
        json.dump(records, f, ensure_ascii=False, indent=2)
    invalidate_cache(UPLOAD_RECORDS_FILE)

def add_upload_record(rel_path, real_name):
    records = load_upload_records()
    records[rel_path] = {'uploader': real_name, 'timestamp': time.time()}
    save_upload_records(records)

def remove_upload_record(rel_path):
    records = load_upload_records()
    if rel_path in records:
        del records[rel_path]
        save_upload_records(records)

def rename_upload_record(old_rel_path, new_rel_path):
    records = load_upload_records()
    if old_rel_path in records:
        records[new_rel_path] = records.pop(old_rel_path)
        save_upload_records(records)

# ---------- 辅助函数 ----------
def safe_filename(filename):
    filename = filename.replace('\\', '').replace('/', '')
    safe = re.sub(r'[^\u4e00-\u9fff\w\.\-]', '', filename)
    if not safe or safe == '.' or safe == '..':
        safe = 'file'
    return safe

def is_safe_path(base_path, target_path):
    target_path = os.path.abspath(target_path)
    base_path = os.path.abspath(base_path)
    return target_path.startswith(base_path)

def hash_password(password, salt=None):
    if salt is None:
        salt = os.urandom(16).hex()
    pwd_hash = hashlib.sha256((password + salt).encode()).hexdigest()
    return salt, pwd_hash

def verify_password(password, salt, pwd_hash):
    return hashlib.sha256((password + salt).encode()).hexdigest() == pwd_hash

def load_users():
    users_file = os.path.join(USER_DATA_DIR, 'users.json')
    return cached_read_json(users_file, default=list)

def save_users(users):
    users_file = os.path.join(USER_DATA_DIR, 'users.json')
    with open(users_file, 'w', encoding='utf-8') as f:
        json.dump(users, f, ensure_ascii=False, indent=2)
    invalidate_cache(users_file)

def get_or_create_token(user_id):
    tokens = cached_read_json(TOKEN_FILE, default=dict)
    if user_id not in tokens:
        token = uuid.uuid4().hex
        tokens[user_id] = token
        with open(TOKEN_FILE, 'w', encoding='utf-8') as f:
            json.dump(tokens, f)
        invalidate_cache(TOKEN_FILE)
    return tokens.get(user_id)

def validate_token(token):
    tokens = cached_read_json(TOKEN_FILE, default=dict)
    for uid, tk in tokens.items():
        if tk == token:
            return uid
    return None

def get_user_avatar_url(user_id):
    for ext in ['png', 'jpg', 'jpeg', 'gif', 'webp']:
        avatar_path = os.path.join(AVATAR_DIR, f'{user_id}.{ext}')
        if os.path.exists(avatar_path):
            return f'/api/avatars/{user_id}.{ext}'
    return None

def notify_admin(msg):
    """向管理系统发送通知"""
    try:
        data = json.dumps({'msg': msg}).encode('utf-8')
        req = urllib.request.Request('http://127.0.0.1:50/api/add_notification', data=data,
                                     headers={'Content-Type': 'application/json'}, method='POST')
        urllib.request.urlopen(req, timeout=1)
        print(f"[通知] 已发送至管理系统: {msg}")
    except Exception as e:
        print(f"[通知] 发送至管理系统失败: {e}")

# ---------- 头像 API ----------
@app.route('/api/avatars/<path:filename>')
def avatar_file(filename):
    return send_from_directory(AVATAR_DIR, filename)

@app.route('/api/upload_avatar', methods=['POST'])
def upload_avatar():
    token = request.form.get('token')
    uid = validate_token(token)
    if not uid:
        return jsonify({'error': '未登录'}), 401
    if 'avatar' not in request.files:
        return jsonify({'error': '未选择文件'}), 400
    file = request.files['avatar']
    if file.filename == '':
        return jsonify({'error': '文件名为空'}), 400
    if not file.content_type.startswith('image/'):
        return jsonify({'error': '仅支持图片文件'}), 400

    for ext in ['png', 'jpg', 'jpeg', 'gif', 'webp']:
        old_path = os.path.join(AVATAR_DIR, f'{uid}.{ext}')
        if os.path.exists(old_path):
            os.remove(old_path)

    temp_path = os.path.join(AVATAR_DIR, f'{uid}_temp.png')
    file.save(temp_path)
    final_path = os.path.join(AVATAR_DIR, f'{uid}.png')
    os.rename(temp_path, final_path)
    avatar_url = f'/api/avatars/{uid}.png'
    return jsonify({'success': True, 'avatar_url': avatar_url})

@app.route('/api/delete_avatar', methods=['POST'])
def delete_avatar():
    data = request.get_json()
    token = data.get('token')
    uid = validate_token(token)
    if not uid:
        return jsonify({'error': '未登录'}), 401
    for ext in ['png', 'jpg', 'jpeg', 'gif', 'webp']:
        path = os.path.join(AVATAR_DIR, f'{uid}.{ext}')
        if os.path.exists(path):
            os.remove(path)
    return jsonify({'success': True})

@app.route('/api/user/avatar', methods=['POST'])
def api_user_avatar():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    uid = validate_token(token)
    if not uid:
        return jsonify({'error': '未登录'}), 401
    if 'avatar' not in request.files:
        return jsonify({'error': '未上传文件'}), 400
    file = request.files['avatar']
    for ext in ['png', 'jpg', 'jpeg', 'gif', 'webp']:
        old = os.path.join(AVATAR_DIR, f'{uid}.{ext}')
        if os.path.exists(old): os.remove(old)
    filename = f'{uid}.jpg'
    filepath = os.path.join(AVATAR_DIR, filename)
    file.save(filepath)
    avatar_url = f'/api/avatars/{uid}.jpg'
    return jsonify({'avatar': avatar_url, 'url': avatar_url})

# ---------- 用户 API ----------
@app.route('/api/register', methods=['POST'])
def register():
    data = request.get_json()
    real_name = data.get('real_name', data.get('username', '')).strip()
    nickname = data.get('nickname', '').strip()
    password = data.get('password', '')
    confirm_password = data.get('confirm_password', password)
    if not real_name or not password:
        return jsonify({'error': '真实姓名和密码不能为空'}), 400
    if password != confirm_password:
        return jsonify({'error': '两次输入的密码不一致'}), 400
    users = load_users()
    if any(u['real_name'] == real_name for u in users):
        return jsonify({'error': '该账户已经存在!请登录'}), 400
    if not nickname:
        nickname = real_name
    uid = str(uuid.uuid4())
    salt, pwd_hash = hash_password(password)
    new_user = {
        'id': uid,
        'real_name': real_name,
        'nickname': nickname,
        'salt': salt,
        'password': pwd_hash
    }
    users.append(new_user)
    save_users(users)
    return jsonify({'success': True})

@app.route('/api/login', methods=['POST'])
def login():
    data = request.get_json()
    username = data.get('username', '').strip()
    password = data.get('password', '')
    users = load_users()
    user = None
    for u in users:
        if u['real_name'] == username:
            user = u
            break
    if not user or not verify_password(password, user['salt'], user['password']):
        return jsonify({'error': '用户名或密码错误'}), 401
    token = get_or_create_token(user['id'])
    avatar_url = get_user_avatar_url(user['id'])
    return jsonify({
        'success': True,
        'token': token,
        'user': {
            'id': user['id'],
            'real_name': user['real_name'],
            'nickname': user['nickname'],
            'avatar_url': avatar_url
        }
    })

@app.route('/api/check_token', methods=['POST'])
def check_token():
    data = request.get_json()
    token = data.get('token')
    uid = validate_token(token)
    if not uid:
        return jsonify({'valid': False}), 401
    users = load_users()
    user = next((u for u in users if u['id'] == uid), None)
    if not user:
        return jsonify({'valid': False}), 401
    avatar_url = get_user_avatar_url(uid)
    return jsonify({
        'valid': True,
        'user': {
            'id': user['id'],
            'real_name': user['real_name'],
            'nickname': user['nickname'],
            'avatar_url': avatar_url
        }
    })

@app.route('/api/update_user', methods=['POST'])
def update_user():
    data = request.get_json()
    token = data.get('token')
    uid = validate_token(token)
    if not uid:
        return jsonify({'error': '未登录'}), 401
    real_name = data.get('real_name')
    nickname = data.get('nickname')
    old_password = data.get('old_password')
    new_password = data.get('new_password')
    confirm_password = data.get('confirm_password')
    users = load_users()
    user = next((u for u in users if u['id'] == uid), None)
    if not user:
        return jsonify({'error': '用户不存在'}), 404
    if real_name:
        if any(u['real_name'] == real_name and u['id'] != uid for u in users):
            return jsonify({'error': '真实姓名已存在'}), 400
        user['real_name'] = real_name
        if not nickname:
            nickname = real_name
    if nickname:
        user['nickname'] = nickname
    if new_password:
        if confirm_password and new_password != confirm_password:
            return jsonify({'error': '两次输入的新密码不一致'}), 400
        if old_password and not verify_password(old_password, user['salt'], user['password']):
            return jsonify({'error': '旧密码错误'}), 400
        salt, pwd_hash = hash_password(new_password)
        user['salt'] = salt
        user['password'] = pwd_hash
    save_users(users)
    return jsonify({'success': True})

@app.route('/api/logout', methods=['POST'])
def logout():
    data = request.get_json()
    token = data.get('token')
    tokens = cached_read_json(TOKEN_FILE, default=dict)
    for uid, tk in list(tokens.items()):
        if tk == token:
            del tokens[uid]
            break
    with open(TOKEN_FILE, 'w', encoding='utf-8') as f:
        json.dump(tokens, f)
    invalidate_cache(TOKEN_FILE)
    return jsonify({'success': True})

# ---------- 通知 API ----------
@app.route('/api/notifications')
def get_notifications():
    q, _ = load_notifications()
    return jsonify(list(q))

@app.route('/api/add_notification', methods=['POST'])
def add_notification_api():
    data = request.get_json()
    msg = data.get('msg', '')
    if msg:
        push_notification(msg, 'resource')
    invalidate_tree_cache(RESOURCE_BASE)
    return '', 200

# ---------- Ping 接口 ----------
@app.route('/api/ping')
def ping():
    return '', 204

# ---------- 客户端 IP ----------
@app.route('/api/client_ip')
def client_ip():
    return request.remote_addr

# ---------- 文件夹权限 ----------
def load_permissions():
    return cached_read_json(PERMISSIONS_FILE, default=dict)

def get_folder_permission(rel_path):
    perms = load_permissions()
    path_parts = rel_path.replace('\\', '/').split('/')
    for i in range(len(path_parts), 0, -1):
        parent = '/'.join(path_parts[:i])
        if parent in perms and perms[parent] == 'ro':
            return 'ro'
    return 'rw'

# ---------- 目录列表 ----------
@app.route('/api/list_dir')
def api_list_dir():
    token = request.headers.get('Authorization', '')
    uid = validate_token(token)
    if not uid:
        return jsonify({'error': '未登录'}), 401
    rel_path = request.args.get('path', '')
    if '..' in rel_path or rel_path.startswith('/') or rel_path.startswith('\\'):
        return jsonify({'error': '非法路径'}), 400
    target_dir = os.path.join(WORK_BASE, rel_path)
    if not os.path.exists(target_dir):
        return jsonify({'error': '目录不存在'}), 404
    if not is_safe_path(WORK_BASE, target_dir):
        return jsonify({'error': '无权访问'}), 403
    dirs, files = [], []
    perms = load_permissions()
    records = load_upload_records()
    try:
        with os.scandir(target_dir) as entries:
            for entry in entries:
                if entry.is_dir():
                    sub_path = os.path.join(rel_path, entry.name).replace('\\', '/')
                    permission = 'rw'
                    if sub_path in perms and perms[sub_path] == 'ro':
                        permission = 'ro'
                    dirs.append({
                        'name': entry.name,
                        'type': 'dir',
                        'path': sub_path,
                        'permission': permission
                    })
                else:
                    file_rel_path = os.path.join(rel_path, entry.name).replace('\\', '/')
                    file_info = {'name': entry.name, 'type': 'file', 'size': entry.stat().st_size}
                    if file_rel_path in records:
                        file_info['uploader'] = records[file_rel_path].get('uploader', '')
                    files.append(file_info)
    except OSError:
        pass
    dirs.sort(key=lambda x: x['name'])
    files.sort(key=lambda x: x['name'])
    return jsonify({'dirs': dirs, 'files': files, 'current_path': rel_path})

@app.route('/api/resource_list_dir')
def api_resource_list_dir():
    rel_path = request.args.get('path', '')
    if '..' in rel_path or rel_path.startswith('/') or rel_path.startswith('\\'):
        return jsonify({'error': '非法路径'}), 400
    target_dir = os.path.join(RESOURCE_BASE, rel_path)
    if not os.path.exists(target_dir):
        return jsonify({'error': '目录不存在'}), 404
    if not is_safe_path(RESOURCE_BASE, target_dir):
        return jsonify({'error': '无权访问'}), 403
    dirs, files = [], []
    try:
        with os.scandir(target_dir) as entries:
            for entry in entries:
                if entry.is_dir():
                    dirs.append({'name': entry.name, 'type': 'dir', 'path': os.path.join(rel_path, entry.name).replace('\\', '/')})
                else:
                    files.append({'name': entry.name, 'type': 'file', 'size': entry.stat().st_size})
    except OSError:
        pass
    dirs.sort(key=lambda x: x['name'])
    files.sort(key=lambda x: x['name'])
    return jsonify({'dirs': dirs, 'files': files, 'current_path': rel_path})

# ---------- 上传作业 ----------
@app.route('/upload', methods=['POST'])
def upload_file():
    token = request.form.get('token')
    uid = validate_token(token)
    if not uid:
        return "未登录", 401
    target_rel_path = request.form.get('path', '')
    file_type = request.form.get('type', 'work')
    if file_type == 'resource':
        if '..' in target_rel_path or target_rel_path.startswith('/') or target_rel_path.startswith('\\'):
            return "非法路径", 400
        target_dir = os.path.join(RESOURCE_BASE, target_rel_path)
        if not os.path.exists(target_dir):
            return "目标文件夹不存在", 404
        if not is_safe_path(RESOURCE_BASE, target_dir):
            return "无权访问", 403
        if get_folder_permission(target_rel_path) == 'ro':
            return "该文件夹为只读权限，无法上传", 403
        if 'file' not in request.files:
            return "未选中文件", 400
        file = request.files['file']
        if file.filename == '':
            return "文件名为空", 400
        filename = safe_filename(file.filename)
        if '.' not in filename or filename.endswith('.'):
            return "文件必须包含扩展名", 400
        file_path = os.path.join(target_dir, filename)
        if os.path.exists(file_path):
            return f"文件 '{filename}' 已存在，请重命名后再上传", 400
        file.save(file_path)
        invalidate_tree_cache(RESOURCE_BASE)
        users = load_users()
        user = next((u for u in users if u['id'] == uid), None)
        real_name = user['real_name'] if user else None
        if real_name:
            msg = f"有素材正在上传 '{filename}'"
            push_notification(msg, 'resource')
            notify_admin(msg)
        return jsonify({'warning': False}), 200
    if '..' in target_rel_path or target_rel_path.startswith('/') or target_rel_path.startswith('\\'):
        return "非法路径", 400
    if get_folder_permission(target_rel_path) == 'ro':
        return "该文件夹为只读权限，无法上传", 403
    if target_rel_path.count('/') <= 1:
        return "上传失败\n该目录为作业根目录\n请展开子文件夹以继续上传", 400
    target_dir = os.path.join(WORK_BASE, target_rel_path)
    if not os.path.exists(target_dir):
        return "目标文件夹不存在", 404
    if not is_safe_path(WORK_BASE, target_dir):
        return "无权访问", 403
    if 'file' not in request.files:
        return "未选中文件", 400
    file = request.files['file']
    if file.filename == '':
        return "文件名为空", 400
    filename = safe_filename(file.filename)
    if '.' not in filename or filename.endswith('.'):
        return "文件必须包含扩展名", 400
    file_path = os.path.join(target_dir, filename)
    if os.path.exists(file_path):
        return f"文件 '{filename}' 已存在，请重命名后再上传", 400
    file.save(file_path)
    invalidate_tree_cache(WORK_BASE)

    users = load_users()
    user = next((u for u in users if u['id'] == uid), None)
    real_name = user['real_name'] if user else None
    file_rel_path = os.path.join(target_rel_path, filename).replace('\\', '/')

    if not real_name:
        print(f"[上传] 警告: 文件已保存但无法获取 uid={uid} 的真实姓名")
        return jsonify({'warning': True, 'message': '文件上传成功，但无法获取真实姓名，请手动检查是否已经重命名!'}), 200

    try:
        add_upload_record(file_rel_path, real_name)
        folder_display = target_rel_path if target_rel_path else '根目录'
        msg = f"{real_name} 上传了 '{filename}' 到 '{folder_display}'"
        push_notification(msg, 'work-upload', file_path=file_rel_path)
        notify_admin(msg)
        notify_admin(msg)
        print(f"[上传] {msg}")
    except Exception as e:
        print(f"[上传] 记录失败: {e}")
    return jsonify({'warning': False}), 200

# ---------- 素材下载 ----------
@app.route('/download', methods=['GET'])
def download_file():
    file_type = request.args.get('type')
    if file_type == 'work':
        return "无权下载作业文件", 403
    elif file_type == 'resource':
        rel_path = request.args.get('rel_path', '')
        filename = request.args.get('filename')
        if not filename:
            return "文件名缺失", 400
        if '..' in rel_path or rel_path.startswith('/') or rel_path.startswith('\\'):
            return "非法路径", 400
        target_dir = os.path.join(RESOURCE_BASE, rel_path)
        if not is_safe_path(RESOURCE_BASE, target_dir):
            return "非法路径", 403
        if not os.path.isfile(os.path.join(target_dir, filename)):
            return "文件不存在", 404
        return send_from_directory(target_dir, filename, as_attachment=True)
    else:
        return "无效的文件类型", 400

# ---------- 重命名作业文件 ----------
@app.route('/api/work/rename', methods=['POST'])
def api_work_rename():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    data = request.get_json()
    path = data.get('path', '')
    new_name = data.get('newName', '')
    if not path or not new_name:
        return jsonify({'error': '路径或新名称缺失'}), 400
    if '..' in path or path.startswith('/') or path.startswith('\\'):
        return jsonify({'error': '非法路径'}), 400
    if '..' in new_name or '/' in new_name or '\\' in new_name:
        return jsonify({'error': '新名称包含非法字符'}), 400
    target = os.path.join(WORK_BASE, path)
    if not is_safe_path(WORK_BASE, target):
        return jsonify({'error': '非法路径'}), 403
    old_ext = os.path.splitext(path)[1]
    new_ext = os.path.splitext(new_name)[1]
    if old_ext.lower() != new_ext.lower():
        return jsonify({'error': '不能修改文件扩展名'}), 400
    new_path = os.path.join(os.path.dirname(target), new_name)
    if os.path.exists(new_path):
        return jsonify({'error': '目标文件已存在'}), 409
    if not os.path.isfile(target):
        if os.path.isfile(new_path):
            return jsonify({'success': True, 'message': '重命名成功'})
        return jsonify({'error': '文件不存在'}), 404
    os.rename(target, new_path)
    if not os.path.isfile(new_path):
        return jsonify({'error': '重命名失败，请重试'}), 500
    new_rel_path = os.path.join(os.path.dirname(path), new_name).replace('\\', '/')
    rename_upload_record(path, new_rel_path)
    invalidate_tree_cache(WORK_BASE)
    old_name = os.path.basename(path)
    msg = f"'{old_name}' 已重命名为 '{new_name}'"
    push_notification(msg, 'work-rename', file_path=new_rel_path)
    notify_admin(msg)
    return jsonify({'success': True, 'message': '重命名成功'})
 

@app.route('/api/work/download')
def api_work_download():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    rel_path = request.args.get('path', '')
    if not rel_path:
        return jsonify({'error': '路径缺失'}), 400
    if '..' in rel_path or rel_path.startswith('/') or rel_path.startswith('\\'):
        return jsonify({'error': '非法路径'}), 400
    target = os.path.join(WORK_BASE, rel_path)
    if not is_safe_path(WORK_BASE, target):
        return jsonify({'error': '非法路径'}), 403
    if not os.path.isfile(target):
        return jsonify({'error': '文件不存在'}), 404
    directory = os.path.dirname(target)
    filename = os.path.basename(target)
    return send_from_directory(directory, filename, as_attachment=True)

@app.route('/api/resource/download')
def api_resource_download():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    rel_path = request.args.get('path', '')
    if not rel_path:
        return jsonify({'error': '路径缺失'}), 400
    if '..' in rel_path or rel_path.startswith('/') or rel_path.startswith('\\'):
        return jsonify({'error': '非法路径'}), 400
    target = os.path.join(RESOURCE_BASE, rel_path)
    if not is_safe_path(RESOURCE_BASE, target):
        return jsonify({'error': '非法路径'}), 403
    if not os.path.isfile(target):
        return jsonify({'error': '文件不存在'}), 404
    directory = os.path.dirname(target)
    filename = os.path.basename(target)
    return send_from_directory(directory, filename, as_attachment=True)

@app.route('/api/rename', methods=['POST'])
def rename_item():
    token = request.headers.get('Authorization', '')
    uid = validate_token(token)
    if not uid:
        return jsonify({'success': False, 'error': '未登录'}), 401
    data = request.get_json()
    if data.get('type') != 'file':
        return jsonify({'success': False, 'error': '只能重命名文件'}), 400
    path = data.get('path', '')
    old_name = data.get('old_name')
    new_name = data.get('new_name')
    if not old_name or not new_name:
        return jsonify({'success': False, 'error': '名称缺失'}), 400
    if get_folder_permission(path) == 'ro':
        return jsonify({'success': False, 'error': '文件夹为只读权限，无法重命名'}), 403
    old_ext = os.path.splitext(old_name)[1]
    new_ext = os.path.splitext(new_name)[1]
    if old_ext != new_ext:
        return jsonify({'success': False, 'error': '不能修改文件扩展名'}), 400
    if '..' in new_name or '/' in new_name or '\\' in new_name:
        return jsonify({'success': False, 'error': '新名称包含非法字符'}), 400
    target_dir = os.path.join(WORK_BASE, path)
    old_path = os.path.join(target_dir, old_name)
    new_path = os.path.join(target_dir, new_name)
    if not is_safe_path(WORK_BASE, old_path) or not is_safe_path(WORK_BASE, new_path):
        return jsonify({'success': False, 'error': '非法路径'}), 403
    if not os.path.exists(old_path):
        return jsonify({'success': False, 'error': '原文件不存在'}), 404
    if os.path.exists(new_path):
        return jsonify({'success': False, 'error': '新名称已存在'}), 409
    os.rename(old_path, new_path)
    invalidate_tree_cache(WORK_BASE)
    old_rel = os.path.join(path, old_name).replace('\\', '/')
    new_rel = os.path.join(path, new_name).replace('\\', '/')
    rename_upload_record(old_rel, new_rel)
    return jsonify({'success': True})

# ---------- 首页 ----------
@app.route('/favicon.ico')
def favicon():
    return send_from_directory(BASE_DIR, 'favicon.ico')

@app.route('/media/<path:filename>')
def media_file(filename):
    media_dir = os.path.join(BASE_DIR, 'media')
    return send_from_directory(media_dir, filename)

@app.route('/api/available_backends')
def available_backends():
    return jsonify(AVAILABLE_BACKENDS)

# 添加在文件末尾，其他路由之后
APP_UPDATE_DIR = os.path.join(BASE_DIR, 'file', 'app')
os.makedirs(APP_UPDATE_DIR, exist_ok=True)
APP_BETA_UPDATE_DIR = os.path.join(BASE_DIR, 'file', 'app_beta')
os.makedirs(APP_BETA_UPDATE_DIR, exist_ok=True)

@app.route('/file/app/<path:filename>')
def serve_app_file(filename):
    return send_from_directory(APP_UPDATE_DIR, filename)

@app.route('/file/app_beta/<path:filename>')
def serve_app_beta_file(filename):
    return send_from_directory(APP_BETA_UPDATE_DIR, filename)

# 在 app.py 末尾（其他路由之后）添加

@app.route('/api/user/info')
def api_user_info():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    uid = validate_token(token)
    if not uid:
        return jsonify({'error': '未登录'}), 401
    users = load_users()
    user = next((u for u in users if u['id'] == uid), None)
    if not user:
        return jsonify({'error': '用户不存在'}), 404
    avatar_url = get_user_avatar_url(uid)
    return jsonify({
        'username': user['real_name'],
        'nickname': user['nickname'],
        'avatar': avatar_url,
        'role': '学生',
        'is_developer': user.get('is_developer', False)
    })

_tree_cache = {}
_tree_cache_lock = threading.Lock()

def build_dir_tree(base_path, rel_path=''):
    target = os.path.join(base_path, rel_path) if rel_path else base_path
    if not os.path.exists(target) or not os.path.isdir(target):
        return None
    node = {'name': os.path.basename(target) or rel_path.split('/')[-1] or 'root', 'path': rel_path, 'type': 'directory', 'children': []}
    perm = get_folder_permission(rel_path)
    if perm == 'ro':
        node['readonly'] = True
    try:
        entries = sorted(os.scandir(target), key=lambda e: e.name)
    except OSError:
        return node
    records = load_upload_records()
    for entry in entries:
        sub_rel = os.path.join(rel_path, entry.name).replace('\\', '/')
        if entry.is_dir():
            child = build_dir_tree(base_path, sub_rel)
            if child:
                perm = get_folder_permission(sub_rel)
                depth = sub_rel.count('/') if sub_rel else 0
                child['readonly'] = (perm == 'ro') and (depth >= 2)
                node['children'].append(child)
        else:
            file_info = {'name': entry.name, 'path': sub_rel, 'type': 'file', 'size': entry.stat().st_size}
            if sub_rel in records:
                file_info['uploader'] = records[sub_rel].get('uploader', '')
            node['children'].append(file_info)
    return node

def get_cached_dir_tree(base_path):
    cache_key = base_path
    now = time.time()
    with _tree_cache_lock:
        entry = _tree_cache.get(cache_key)
        if entry and (now - entry['time']) < 5:
            return entry['data']
    tree = build_dir_tree(base_path, '')
    with _tree_cache_lock:
        _tree_cache[cache_key] = {'time': time.time(), 'data': tree}
    return tree

def invalidate_tree_cache(base_path=None):
    with _tree_cache_lock:
        if base_path:
            _tree_cache.pop(base_path, None)
        else:
            _tree_cache.clear()

@app.route('/api/work/tree')
def api_work_tree():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    tree = get_cached_dir_tree(WORK_BASE)
    return jsonify(tree)

@app.route('/api/resource/notify', methods=['POST'])
def notify_resource_update():
    data = request.get_json()
    msg = data.get('msg', '新素材已收到') if data else '新素材已收到'
    push_notification(msg, 'resource')
    return '', 200

@app.route('/api/resource/tree')
def api_resource_tree():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    tree = get_cached_dir_tree(RESOURCE_BASE)
    return jsonify(tree)

_weather_cache = None

@app.route('/api/weather')
def api_weather():
    global _weather_cache
    try:
        url = 'https://wttr.in/Anji?format=j1&lang=zh'
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        resp = urllib.request.urlopen(req, timeout=5)
        data = json.loads(resp.read().decode('utf-8'))
        cur = data.get('current_condition', [{}])[0]
        result = {
            'temp': cur.get('temp_C', ''),
            'weather': cur.get('lang_zh', [{}])[0].get('value', '') if cur.get('lang_zh') else '',
            'text': cur.get('weatherDesc', [{}])[0].get('value', '') if cur.get('weatherDesc') else '',
            'humidity': cur.get('humidity', ''),
            'windSpeed': cur.get('windspeedKmph', '')
        }
        _weather_cache = result
        return jsonify(result)
    except Exception as e:
        print(f'天气获取失败: {e}')
        if _weather_cache:
            return jsonify(_weather_cache)
        return jsonify({'error': '获取失败'}), 500

@app.route('/api/check_update')
def api_check_update():
    try:
        # 优先读取本地 version.json
        local_path = os.path.join(BASE_DIR, 'file', 'app', 'version.json')
        if os.path.exists(local_path):
            with open(local_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            return jsonify(data)
        # 回退到 HTTP 远程拉取
        update_url = _server_cfg.get('update_version_url', '')
        req = urllib.request.Request(update_url, headers={'User-Agent': 'Mozilla/5.0'})
        resp = urllib.request.urlopen(req, timeout=2)
        data = json.loads(resp.read().decode('utf-8'))
        return jsonify(data)
    except Exception as e:
        return jsonify({'available': False, 'error': str(e)})

@app.route('/api/search')
def api_search():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    keyword = request.args.get('keyword', '').strip()
    if not keyword:
        return jsonify([])
    results = []
    for root, dirs, files in os.walk(WORK_BASE):
        for f in files:
            if keyword.lower() in f.lower():
                full_path = os.path.join(root, f)
                rel_path = os.path.relpath(full_path, WORK_BASE).replace('\\', '/')
                results.append({
                    'name': f,
                    'filename': f,
                    'path': rel_path,
                    'size': os.path.getsize(full_path),
                    'mtime': os.path.getmtime(full_path),
                    'uploader': ''
                })
    results.sort(key=lambda x: x['mtime'], reverse=True)
    return jsonify(results)

@app.route('/api/announcements')
def api_announcements():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    ann_path = os.path.join(WORK_BASE, '..', 'announcements.json')
    if not os.path.exists(ann_path):
        return jsonify([])
    try:
        with open(ann_path, 'r', encoding='utf-8') as f:
            data = json.load(f)
        if isinstance(data, list):
            return jsonify(data)
        return jsonify(data.get('announcements', []))
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ---------- 开发者文件/文件夹管理 ----------

def _get_base_dir(file_type):
    if file_type == 'resource':
        return RESOURCE_BASE
    return WORK_BASE

def _is_local_request(req):
    addr = req.remote_addr or ''
    if addr.startswith('127.') or addr.startswith('10.') or addr.startswith('192.168.'):
        return True
    if addr.startswith('172.') and 16 <= int(addr.split('.')[1]) <= 31:
        return True
    return False

@app.route('/api/file/delete', methods=['POST'])
def api_file_delete():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    data = request.get_json()
    path = data.get('path', '')
    file_type = data.get('type', 'work')
    if not path:
        return jsonify({'error': '路径缺失'}), 400
    if '..' in path or path.startswith('/') or path.startswith('\\'):
        return jsonify({'error': '非法路径'}), 400
    base_dir = _get_base_dir(file_type)
    target = os.path.join(base_dir, path)
    if not is_safe_path(base_dir, target):
        return jsonify({'error': '非法路径'}), 403
    if not os.path.isfile(target):
        return jsonify({'error': '文件不存在'}), 404
    os.remove(target)
    invalidate_tree_cache(base_dir)
    return jsonify({'message': '删除成功'})

@app.route('/api/work/delete_own', methods=['POST'])
def api_work_delete_own():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    uid = validate_token(token)
    if not uid:
        return jsonify({'error': '未登录'}), 401
    users = load_users()
    user = next((u for u in users if u['id'] == uid), None)
    if not user:
        return jsonify({'error': '用户不存在'}), 404
    data = request.get_json()
    path = data.get('path', '')
    file_type = data.get('type', 'work')
    if not path:
        return jsonify({'error': '路径缺失'}), 400
    if '..' in path or path.startswith('/') or path.startswith('\\'):
        return jsonify({'error': '非法路径'}), 400
    base_dir = _get_base_dir(file_type)
    target = os.path.join(base_dir, path)
    if not is_safe_path(base_dir, target):
        return jsonify({'error': '非法路径'}), 403
    if not os.path.isfile(target):
        return jsonify({'error': '文件不存在'}), 404
    records = load_upload_records()
    record = records.get(path)
    if not record or record.get('uploader') != user['real_name']:
        return jsonify({'error': '无权删除，只能删除自己上传的作业'}), 403
    os.remove(target)
    remove_upload_record(path)
    invalidate_tree_cache(base_dir)
    return jsonify({'message': '删除成功'})

@app.route('/api/file/move', methods=['POST'])
def api_file_move():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    data = request.get_json()
    path = data.get('path', '')
    target_path = data.get('target_path', '')
    file_type = data.get('type', 'work')
    if not path or not target_path:
        return jsonify({'error': '路径缺失'}), 400
    if '..' in path or '..' in target_path:
        return jsonify({'error': '非法路径'}), 400
    base_dir = _get_base_dir(file_type)
    src = os.path.join(base_dir, path)
    dest_dir = os.path.join(base_dir, target_path)
    if not is_safe_path(base_dir, src) or not is_safe_path(base_dir, dest_dir):
        return jsonify({'error': '非法路径'}), 403
    if not os.path.isfile(src):
        return jsonify({'error': '源文件不存在'}), 404
    if not os.path.isdir(dest_dir):
        return jsonify({'error': '目标目录不存在'}), 404
    filename = os.path.basename(src)
    dest_file = os.path.join(dest_dir, filename)
    if os.path.exists(dest_file):
        return jsonify({'error': '目标目录已有同名文件'}), 409
    shutil.move(src, dest_file)
    invalidate_tree_cache(base_dir)
    return jsonify({'message': '移动成功'})

@app.route('/api/folder/new', methods=['POST'])
def api_folder_new():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    data = request.get_json()
    parent_path = data.get('parent_path', '')
    folder_name = data.get('folder_name', '')
    file_type = data.get('type', 'work')
    if not parent_path or not folder_name:
        return jsonify({'error': '路径或名称缺失'}), 400
    if '..' in parent_path or '/' in folder_name or '\\' in folder_name:
        return jsonify({'error': '非法路径或名称'}), 400
    base_dir = _get_base_dir(file_type)
    target = os.path.join(base_dir, parent_path, folder_name)
    if not is_safe_path(base_dir, target):
        return jsonify({'error': '非法路径'}), 403
    if os.path.exists(target):
        return jsonify({'error': '文件夹已存在'}), 409
    os.makedirs(target)
    invalidate_tree_cache(base_dir)
    return jsonify({'message': '文件夹创建成功'})

@app.route('/api/folder/set_permission', methods=['POST'])
def api_folder_set_permission():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    data = request.get_json()
    path = data.get('path', '')
    perm = data.get('permission', '')
    file_type = data.get('type', 'work')
    if not path or perm not in ('ro', 'rw'):
        return jsonify({'error': '参数无效'}), 400
    if '..' in path:
        return jsonify({'error': '非法路径'}), 400
    base_dir = _get_base_dir(file_type)
    target = os.path.join(base_dir, path)
    if not is_safe_path(base_dir, target):
        return jsonify({'error': '非法路径'}), 403
    if not os.path.isdir(target):
        return jsonify({'error': '目录不存在'}), 404
    perms = load_permissions()
    if perm == 'rw':
        perms.pop(path, None)
    else:
        perms[path] = 'ro'
    with open(PERMISSIONS_FILE, 'w', encoding='utf-8') as f:
        json.dump(perms, f, ensure_ascii=False, indent=2)
    invalidate_cache(PERMISSIONS_FILE)
    invalidate_tree_cache(base_dir)
    perm_text = '只读' if perm == 'ro' else '可读写'
    msg = f"文件夹 '{path}' 权限已设为 {perm_text}"
    push_notification(msg, 'perm')
    return jsonify({'message': '权限已更新'})

@app.route('/api/folder/download_zip')
def api_folder_download_zip():
    token = request.headers.get('Authorization', '').replace('Bearer ', '') or request.args.get('token', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    path = request.args.get('path', '')
    file_type = request.args.get('type', 'work')
    if not path:
        return jsonify({'error': '路径缺失'}), 400
    if '..' in path:
        return jsonify({'error': '非法路径'}), 400
    base_dir = _get_base_dir(file_type)
    target = os.path.join(base_dir, path)
    if not is_safe_path(base_dir, target):
        return jsonify({'error': '非法路径'}), 403
    if not os.path.isdir(target):
        return jsonify({'error': '目录不存在'}), 404
    total_size = 0
    for root, dirs, files in os.walk(target):
        for f in files:
            fp = os.path.join(root, f)
            try:
                total_size += os.path.getsize(fp)
            except OSError:
                pass
    is_local = _is_local_request(request)
    max_size = 16 * 1024 * 1024
    if not is_local and total_size > max_size:
        return jsonify({'error': '请在局域网内下载', 'size': total_size, 'max': max_size}), 400
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix='.zip')
    tmp_path = tmp.name
    tmp.close()
    try:
        with zipfile.ZipFile(tmp_path, 'w', zipfile.ZIP_DEFLATED) as zf:
            for root, dirs, files in os.walk(target):
                for f in files:
                    fp = os.path.join(root, f)
                    arcname = os.path.relpath(fp, target)
                    zf.write(fp, arcname)
        dir_name = os.path.basename(target) or 'download'
        return send_file(tmp_path, as_attachment=True, download_name=dir_name + '.zip', mimetype='application/zip')
    except Exception as e:
        try:
            os.remove(tmp_path)
        except OSError:
            pass
        return jsonify({'error': '打包失败: ' + str(e)}), 500

@app.route('/api/folder/rename', methods=['POST'])
def api_folder_rename():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    data = request.get_json()
    path = data.get('path', '')
    new_name = data.get('newName', '')
    file_type = data.get('type', 'work')
    if not path or not new_name:
        return jsonify({'error': '路径或新名称缺失'}), 400
    if '..' in path or path.startswith('/') or path.startswith('\\'):
        return jsonify({'error': '非法路径'}), 400
    if '/' in new_name or '\\' in new_name:
        return jsonify({'error': '新名称包含非法字符'}), 400
    base_dir = _get_base_dir(file_type)
    target = os.path.join(base_dir, path)
    if not is_safe_path(base_dir, target):
        return jsonify({'error': '非法路径'}), 403
    parent_dir = os.path.dirname(target)
    new_path = os.path.join(parent_dir, new_name)
    if os.path.exists(new_path):
        return jsonify({'error': '目标文件夹已存在'}), 409
    if not os.path.isdir(target):
        if os.path.isdir(new_path):
            return jsonify({'success': True, 'message': '重命名成功'})
        return jsonify({'error': '目录不存在'}), 404
    os.rename(target, new_path)
    if not os.path.isdir(new_path):
        return jsonify({'error': '重命名失败，请重试'}), 500
    old_rel = path.replace('\\', '/')
    new_rel = os.path.join(os.path.dirname(path), new_name).replace('\\', '/')
    records = load_upload_records()
    updated = {}
    for p, v in records.items():
        if p.startswith(old_rel + '/') or p == old_rel:
            updated[new_rel + p[len(old_rel):]] = v
        else:
            updated[p] = v
    if updated != records:
        save_upload_records(updated)
    invalidate_tree_cache(base_dir)
    old_name = os.path.basename(path)
    msg = f"'{old_name}' 已重命名为 '{new_name}'"
    ntype = 'work-rename' if file_type == 'work' else 'resource-rename'
    push_notification(msg, ntype, file_path=new_rel)
    notify_admin(msg)
    return jsonify({'success': True, 'message': '重命名成功'})

# ---------- 帮我交作业 ----------
@app.route('/api/homework/copy', methods=['POST'])
def api_homework_copy():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    uid = validate_token(token)
    if not uid:
        return jsonify({'error': '未登录'}), 401
    users = load_users()
    user = next((u for u in users if u['id'] == uid), None)
    if not user:
        return jsonify({'error': '用户不存在'}), 404
    real_name = user['real_name']
    data = request.get_json()
    folder_path = data.get('folder_path', '')
    files = data.get('files', [])
    new_name = (data.get('new_name', '') or '').strip()
    new_paths = []  # 记录新文件路径，供前端高亮使用
    if not folder_path or not files:
        return jsonify({'error': '参数缺失'}), 400
    if '..' in folder_path or folder_path.startswith('/') or folder_path.startswith('\\'):
        return jsonify({'error': '非法路径'}), 400
    target_dir = os.path.join(WORK_BASE, folder_path)
    if not is_safe_path(WORK_BASE, target_dir):
        return jsonify({'error': '非法路径'}), 403
    if not os.path.isdir(target_dir):
        return jsonify({'error': '目标目录不存在'}), 404
    copied_count = 0
    errors = []
    for filename in files:
        safe_name = filename.replace('/', '').replace('\\', '')
        if safe_name != filename:
            errors.append(f"'{filename}' 文件名包含非法字符")
            continue
        src_file = os.path.join(target_dir, safe_name)
        if not os.path.isfile(src_file):
            errors.append(f"'{safe_name}' 源文件不存在")
            continue
        name_parts = safe_name.rsplit('.', 1)
        if new_name:
            base = new_name
        else:
            base = f"{name_parts[0]}_{real_name}"
        ext = name_parts[1] if len(name_parts) == 2 else ''
        new_filename = f"{base}.{ext}" if ext else base
        dest_file = os.path.join(target_dir, new_filename)
        counter = 1
        while os.path.exists(dest_file) and os.path.isfile(dest_file):
            new_filename = f"{base}_{counter}.{ext}" if ext else f"{base}_{counter}"
            dest_file = os.path.join(target_dir, new_filename)
            counter += 1
        shutil.copy2(src_file, dest_file)
        file_rel_path = os.path.join(folder_path, new_filename).replace('\\', '/')
        add_upload_record(file_rel_path, real_name)
        new_paths.append(file_rel_path)
        if real_name:
            msg = f"{real_name} 上传了 '{new_filename}' 到 '{folder_path}'"
            push_notification(msg, 'work-upload', file_path=file_rel_path)
            notify_admin(msg)
        copied_count += 1
    invalidate_tree_cache(WORK_BASE)
    if errors:
        return jsonify({
            'message': f'已复制 {copied_count} 个文件，{len(errors)} 个失败: {"; ".join(errors)}',
            'copied_count': copied_count,
            'errors': errors,
            'new_paths': new_paths
        })
    return jsonify({
        'message': f'已复制 {copied_count} 个文件',
        'copied_count': copied_count,
        'new_paths': new_paths
    })

# ---------- 作业提交统计 ----------
_classuser_name = _server_cfg.get('classuser_excel_filename', '')
CLASS_USER_XLSX = os.path.join(BASE_DIR, 'file', 'classuser', _classuser_name) if _classuser_name else ''
STATS_TMP_DIR = os.path.join(BASE_DIR, 'tmp_stats')


def _dir_has_files(path):
    for _root, _dirs, files in os.walk(path):
        if files:
            return True
    return False


def _build_folder_tree(path):
    node = {'name': os.path.basename(path) or path, 'path': path, 'files': [], 'children': []}
    try:
        entries = os.listdir(path)
    except OSError:
        return node
    for entry in sorted(entries):
        full = os.path.join(path, entry)
        if os.path.isfile(full):
            node['files'].append(entry)
        elif os.path.isdir(full) and _dir_has_files(full):
            node['children'].append(_build_folder_tree(full))
    return node


def _read_class_users(filepath):
    wb = openpyxl.load_workbook(filepath, data_only=True)
    ws = wb.active
    class_name = ''
    skip_words = {'序号', '姓名', '学号', '编号', '班级'}
    for rr in (1, 2):
        for cc in range(1, 8):
            v = str(ws.cell(row=rr, column=cc).value or '').strip()
            if v and not v.isdigit() and v not in skip_words:
                class_name = v
                break
        if class_name:
            break
    if not class_name:
        class_name = str(ws['A3'].value or '').strip()
    names, ids = [], []
    row = 3
    while True:
        name = ws.cell(row=row, column=2).value
        sid = ws.cell(row=row, column=3).value
        if name is None or str(name).strip() == '':
            break
        names.append(str(name).strip())
        ids.append(str(sid).strip() if sid is not None else '')
        row += 1
    return class_name, names, ids


def _flatten_blocks(root):
    blocks = [{'name': root['name'], 'node': root, 'depth': 1}]

    def walk(node, depth):
        for child in node['children']:
            blocks.append({'name': child['name'], 'node': child, 'depth': depth})
            walk(child, depth + 1)
    walk(root, 2)
    return blocks


def _match_block_files(node, names):
    submitted = set()
    unmatched = []
    for f in node.get('files', []):
        hit = False
        for i, nm in enumerate(names):
            if nm and nm in f:
                submitted.add(i)
                hit = True
        if not hit and f:
            unmatched.append(f)
    return submitted, unmatched


def _generate_statistics_xlsx(out_path, class_name, names, ids, cols):
    from openpyxl.utils import get_column_letter
    from openpyxl.styles import Border, Side, Alignment, Font, PatternFill

    fen = Font(name='黑体', size=11)
    thin = Side(style='thin', color='000000')
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    center = Alignment(horizontal='center', vertical='center')
    light_fills = ['FFD9EAD3', 'FFCFE2F3', 'FFFFF2CC', 'FFFCE5CD', 'FFE4DFEC', 'FFFFE4E1', 'FFD0ECE8']

    wb = openpyxl.Workbook()
    try:
        wb._named_styles['Normal'].font = fen
    except Exception:
        pass
    ws = wb.active
    ws.title = '提交情况'
    n = len(names)
    total_hw = sum(1 for b in cols if b is not None and b['node'].get('files'))
    base_cols = 3 + len(cols)
    rate_col = base_cols + 1
    total_cols = base_cols + 2

    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=total_cols)
    c1 = ws.cell(row=1, column=1, value=class_name)
    c1.font = Font(name='黑体', bold=True, size=14)
    c1.alignment = center
    for col in range(1, total_cols + 1):
        ws.cell(row=1, column=col).border = border

    for ci, label in {1: '序号', 2: '姓名', 3: '学号'}.items():
        cell = ws.cell(row=2, column=ci, value=label)
        cell.border = border
        cell.alignment = center
        cell.font = Font(name='黑体', bold=True)

    for i, b in enumerate(cols):
        ci = 4 + i
        if b is None:
            continue
        cell = ws.cell(row=2, column=ci, value=b['name'])
        cell.border = border
        cell.alignment = center
        cell.font = Font(name='黑体', bold=True)

    fill_by_col = {}
    run_fill = None
    run_idx = 0
    for i, b in enumerate(cols):
        if b is None:
            continue
        if b['depth'] == 2:
            run_fill = PatternFill(start_color=light_fills[run_idx % len(light_fills)], end_color=light_fills[run_idx % len(light_fills)], fill_type='solid')
            run_idx += 1
        if b['depth'] >= 2 and run_fill is not None:
            fill_by_col[4 + i] = run_fill

    hw_results = []
    for b in cols:
        if b is not None and b['node'].get('files'):
            submitted, _um = _match_block_files(b['node'], names)
            hw_results.append((b, submitted))
        else:
            hw_results.append((b, None))

    for r, (i, nm, sid) in enumerate(zip(range(1, n + 1), names, ids)):
        row = 3 + r
        for ci in range(1, 4):
            cell = ws.cell(row=row, column=ci, value=(i if ci == 1 else (nm if ci == 2 else sid)))
            cell.border = border
            cell.alignment = center
            cell.font = fen
        cnt = 0
        for bi, (b, submitted) in enumerate(hw_results):
            ci = 4 + bi
            if b is None:
                continue
            cell = ws.cell(row=row, column=ci)
            if submitted is not None:
                if (i - 1) in submitted:
                    cell.value = '√'
                    cnt += 1
                else:
                    cell.value = '○'
                cell.alignment = center
                cell.font = fen
            cell.border = border
            if ci in fill_by_col:
                cell.fill = fill_by_col[ci]
        cc = ws.cell(row=row, column=base_cols, value='{}/{}'.format(cnt, total_hw))
        cc.border = border
        cc.alignment = center
        cc.font = fen
        cc.number_format = '@'
        rc = ws.cell(row=row, column=rate_col)
        if total_hw > 0:
            rc.value = round(cnt / total_hw * 100, 2)
            rc.number_format = '0.00"%"'
        rc.border = border
        rc.alignment = center
        rc.font = fen
    for ci, fl in fill_by_col.items():
        ws.cell(row=2, column=ci).fill = fl
    for ci, label in {base_cols: '完成数量', rate_col: '完成率'}.items():
        cell = ws.cell(row=2, column=ci, value=label)
        cell.border = border
        cell.alignment = center
        cell.font = Font(name='黑体', bold=True)

    def disp_width(text):
        if text is None:
            return 0
        s = str(text)
        if s.startswith('='):
            return 0
        return sum(2 if ord(ch) > 127 else 1 for ch in s)

    for ci in range(1, total_cols + 1):
        mx = 0
        for rr in range(2, 3 + n):
            v = ws.cell(row=rr, column=ci).value
            if v is not None:
                mx = max(mx, disp_width(v))
        ws.column_dimensions[get_column_letter(ci)].width = mx + 4

    wb.save(out_path)


@app.route('/api/homework/statistics', methods=['POST'])
def api_homework_statistics():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    data = request.get_json() or {}
    path = data.get('path', '')
    file_type = data.get('type', 'work')
    if not path:
        return jsonify({'error': '路径缺失'}), 400
    if '..' in path:
        return jsonify({'error': '非法路径'}), 400
    base_dir = _get_base_dir(file_type)
    target = os.path.join(base_dir, path)
    if not is_safe_path(base_dir, target):
        return jsonify({'error': '非法路径'}), 403
    if not os.path.isdir(target):
        return jsonify({'error': '目录不存在'}), 404
    if not CLASS_USER_XLSX or not os.path.exists(CLASS_USER_XLSX):
        return jsonify({'error': '班级名单文件不存在，请在 config.json 中配置 classuser_excel_filename'}), 500
    try:
        class_name, names, ids = _read_class_users(CLASS_USER_XLSX)
        root = _build_folder_tree(target)
        cols = _flatten_blocks(root)
        unmatched = []
        for b in cols:
            if b is not None and b['node'].get('files'):
                _sub, _um = _match_block_files(b['node'], names)
                for f in _um:
                    if f not in unmatched:
                        unmatched.append(f)
        if not names:
            return jsonify({'error': '班级名单为空'}), 500
        dir_name = os.path.basename(target) or '作业'
        fname = '作业提交统计_{}_{}.xlsx'.format(dir_name, int(time.time()))
        out_path = os.path.join(STATS_TMP_DIR, fname)
        if not os.path.isdir(STATS_TMP_DIR):
            os.makedirs(STATS_TMP_DIR, exist_ok=True)
        _generate_statistics_xlsx(out_path, class_name, names, ids, cols)
        try:
            cutoff = time.time() - 3600
            for old in os.listdir(STATS_TMP_DIR):
                op = os.path.join(STATS_TMP_DIR, old)
                if os.path.isfile(op) and os.path.getmtime(op) < cutoff:
                    os.remove(op)
        except OSError:
            pass
        return jsonify({'success': True, 'filename': fname, 'unmatched': unmatched})
    except Exception as e:
        return jsonify({'error': '统计失败: ' + str(e)}), 500


@app.route('/api/homework/statistics/download')
def api_homework_statistics_download():
    token = request.args.get('token', '')
    if not validate_token(token):
        return jsonify({'error': '未登录'}), 401
    filename = request.args.get('filename', '')
    if not filename or filename != os.path.basename(filename):
        return jsonify({'error': '非法文件名'}), 400
    full = os.path.join(STATS_TMP_DIR, filename)
    if not is_safe_path(STATS_TMP_DIR, full) or not os.path.isfile(full):
        return jsonify({'error': '文件不存在'}), 404
    return send_file(full, as_attachment=True, download_name=filename)

# ==================== 收集表 ====================
import io as _survey_io

SURVEY_DIR = os.path.join(BASE_DIR, 'survey')
SURVEY_TASKS_FILE = os.path.join(SURVEY_DIR, 'tasks.json')
SURVEY_NAME_QID = 'name'
SURVEY_NAME_LABEL = '请填写你的真实姓名（确认你的名字，防止误填）'
_survey_lock = threading.Lock()


def _survey_now_ms():
    return int(time.time() * 1000)


def _survey_safe_name(name):
    s = re.sub(r'[\\/:*?"<>|\r\n\t]', '_', str(name or '')).strip().strip('.')
    return s[:60]


def _survey_load_tasks():
    try:
        if os.path.exists(SURVEY_TASKS_FILE):
            with open(SURVEY_TASKS_FILE, 'r', encoding='utf-8') as f:
                data = json.load(f)
                if isinstance(data, list):
                    return data
    except (OSError, ValueError):
        pass
    return []


def _survey_save_tasks(tasks):
    os.makedirs(SURVEY_DIR, exist_ok=True)
    tmp = SURVEY_TASKS_FILE + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(tasks, f, ensure_ascii=False, indent=2)
    os.replace(tmp, SURVEY_TASKS_FILE)


def _survey_task_dir(task):
    return os.path.join(SURVEY_DIR, _survey_safe_name(task.get('name', '')))


def _survey_read_subs(task):
    d = _survey_task_dir(task)
    p = os.path.join(d, _survey_safe_name(task.get('name', '')) + '.json')
    try:
        if os.path.exists(p):
            with open(p, 'r', encoding='utf-8') as f:
                data = json.load(f)
                if isinstance(data, dict):
                    return data
    except (OSError, ValueError):
        pass
    return {}


def _survey_write_subs(task, subs):
    d = _survey_task_dir(task)
    os.makedirs(d, exist_ok=True)
    p = os.path.join(d, _survey_safe_name(task.get('name', '')) + '.json')
    tmp = p + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(subs, f, ensure_ascii=False, indent=2)
    os.replace(tmp, p)


def _survey_roster():
    if not CLASS_USER_XLSX or not os.path.exists(CLASS_USER_XLSX):
        return []
    try:
        _cn, names, _ids = _read_class_users(CLASS_USER_XLSX)
        out = []
        for n in names:
            n = str(n).strip()
            if n and n not in out:
                out.append(n)
        return out
    except Exception:
        return []


def _survey_auth_user():
    token = request.headers.get('Authorization', '').replace('Bearer ', '').strip()
    if not token:
        token = request.args.get('token', '')
    uid = validate_token(token) if token else None
    if not uid:
        return None
    users = load_users()
    return next((u for u in users if u['id'] == uid), None)


def _survey_is_active(task, now=None):
    if not task or task.get('ended'):
        return False
    if now is None:
        now = _survey_now_ms()
    try:
        end_at = int(task.get('endAt') or 0)
    except Exception:
        end_at = 0
    return end_at > 0 and now < end_at


def _survey_public_task(t):
    return {
        'id': t.get('id', ''),
        'name': t.get('name', ''),
        'createdAt': t.get('createdAt', 0),
        'endAt': t.get('endAt', 0),
        'ended': bool(t.get('ended')),
        'questions': t.get('questions', []),
    }


def _survey_build_questions(raw_questions):
    """整理问题列表：固定姓名项在首位（不可移除），其余问题保留/分配 id"""
    out = [{'id': SURVEY_NAME_QID, 'label': SURVEY_NAME_LABEL, 'required': True, 'fixed': True}]
    seen = {SURVEY_NAME_QID}
    if not isinstance(raw_questions, list):
        return out
    for item in raw_questions[:50]:
        if not isinstance(item, dict):
            continue
        label = str(item.get('label', '')).replace('\r', ' ').replace('\n', ' ').strip()[:100]
        if not label:
            continue
        qid = str(item.get('id', '')).strip()
        if (not qid) or qid in seen or (not re.match(r'^[A-Za-z0-9_]{1,40}$', qid)):
            qid = 'q_' + uuid.uuid4().hex[:10]
        seen.add(qid)
        out.append({'id': qid, 'label': label, 'required': bool(item.get('required', False))})
    return out


def _survey_clean_answers(questions, answers):
    """单行化并校验必填，返回 (cleaned, error)"""
    if not isinstance(answers, dict):
        answers = {}
    cleaned = {}
    for q in questions:
        v = answers.get(q.get('id'), '')
        v = '' if v is None else str(v)
        v = v.replace('\r', ' ').replace('\n', ' ').strip()[:200]
        if q.get('required') and not v:
            return None, '请填写：' + q.get('label', '')
        cleaned[q.get('id', '')] = v
    return cleaned, ''


def _survey_fmt_time(ms):
    try:
        if not ms:
            return ''
        return time.strftime('%Y-%m-%d %H:%M', time.localtime(int(ms) / 1000))
    except Exception:
        return ''


def _survey_require_admin():
    user = _survey_auth_user()
    if not user:
        return None, (jsonify({'error': '未登录'}), 401)
    if not user.get('is_developer'):
        return None, (jsonify({'error': '无权限'}), 403)
    return user, None


@app.route('/api/survey/pending')
def api_survey_pending():
    user = _survey_auth_user()
    if not user:
        return jsonify({'error': '未登录'}), 401
    me = str(user.get('real_name', '')).strip()
    roster = _survey_roster()
    tasks = []
    in_roster = bool(me) and me in roster
    now = _survey_now_ms()
    for t in _survey_load_tasks():
        if not _survey_is_active(t, now):
            continue
        item = _survey_public_task(t)
        if in_roster:
            subs = _survey_read_subs(t)
            rec = subs.get(me)
            item['filled'] = rec is not None
            item['answers'] = (rec or {}).get('answers', {})
            item['helpBy'] = (rec or {}).get('by', '') if (rec and rec.get('mode') == 'help') else ''
        else:
            item['filled'] = False
            item['answers'] = {}
            item['helpBy'] = ''
        tasks.append(item)
    tasks.sort(key=lambda x: x.get('createdAt', 0))
    return jsonify({'tasks': tasks, 'me': me, 'inRoster': in_roster})


@app.route('/api/survey/check_name')
def api_survey_check_name():
    user = _survey_auth_user()
    if not user:
        return jsonify({'error': '未登录'}), 401
    task_id = str(request.args.get('taskId', ''))
    name = str(request.args.get('name', '')).strip()
    me = str(user.get('real_name', '')).strip()
    if not name:
        return jsonify({'exists': False, 'error': '请输入对方真实姓名'}), 400
    if name == me:
        return jsonify({'exists': True, 'error': '这是你自己的姓名，请直接填写'}), 400
    roster = _survey_roster()
    if name not in roster:
        return jsonify({'exists': False, 'error': '名单中没有该用户，请检查姓名'}), 404
    task = next((t for t in _survey_load_tasks() if str(t.get('id')) == task_id), None)
    if not task:
        return jsonify({'error': '收集表不存在'}), 404
    if not _survey_is_active(task):
        return jsonify({'error': '该收集表已结束'}), 400
    subs = _survey_read_subs(task)
    if name in subs:
        return jsonify({'exists': True, 'filled': True, 'error': '该用户已经填写'}), 409
    return jsonify({'exists': True, 'filled': False})


@app.route('/api/survey/submit', methods=['POST'])
def api_survey_submit():
    user = _survey_auth_user()
    if not user:
        return jsonify({'error': '未登录'}), 401
    data = request.get_json(silent=True) or {}
    task_id = str(data.get('taskId', ''))
    mode = 'help' if data.get('mode') == 'help' else 'self'
    me = str(user.get('real_name', '')).strip()
    roster = _survey_roster()
    if mode == 'self' and me not in roster:
        return jsonify({'error': '班级名单没有你的信息，无法自己填写'}), 403
    target = str(data.get('targetName', '')).strip() if mode == 'help' else me
    with _survey_lock:
        task = next((t for t in _survey_load_tasks() if str(t.get('id')) == task_id), None)
        if not task:
            return jsonify({'error': '收集表不存在'}), 404
        now = _survey_now_ms()
        if not _survey_is_active(task, now):
            return jsonify({'error': '该收集表已结束'}), 400
        if mode == 'help':
            if not target:
                return jsonify({'error': '请填写对方真实姓名'}), 400
            if target == me:
                return jsonify({'error': '不能帮助自己填写'}), 400
            if target not in roster:
                return jsonify({'error': '名单中没有该用户'}), 404
        subs = _survey_read_subs(task)
        if mode == 'help' and target in subs:
            return jsonify({'error': '该用户已经填写'}), 409
        questions = task.get('questions', [])
        cleaned, err = _survey_clean_answers(questions, data.get('answers'))
        if err:
            return jsonify({'error': err}), 400
        if str(cleaned.get(SURVEY_NAME_QID, '')).strip() != target:
            side = '对方' if mode == 'help' else '当前账号'
            return jsonify({'error': '真实姓名与' + side + '不一致，请确认后重试'}), 400
        old = subs.get(target) or {}
        subs[target] = {
            'answers': cleaned,
            'firstAt': old.get('firstAt') or now,
            'updatedAt': now,
            'mode': mode,
            'by': me,
        }
        _survey_write_subs(task, subs)
    return jsonify({'success': True})


@app.route('/api/survey/admin/list')
def api_survey_admin_list():
    user, err = _survey_require_admin()
    if err:
        return err
    roster = _survey_roster()
    total = len(roster)
    now = _survey_now_ms()
    out = []
    for t in _survey_load_tasks():
        subs = _survey_read_subs(t)
        filled = sum(1 for n in roster if n in subs)
        item = _survey_public_task(t)
        item['filledCount'] = filled
        item['total'] = total
        item['active'] = _survey_is_active(t, now)
        out.append(item)
    out.sort(key=lambda x: (0 if x['active'] else 1, -x.get('createdAt', 0)))
    return jsonify({'tasks': out, 'total': total})


@app.route('/api/survey/admin/create', methods=['POST'])
def api_survey_admin_create():
    user, err = _survey_require_admin()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    name = str(data.get('name', '')).replace('\r', ' ').replace('\n', ' ').strip()[:60]
    if not name:
        return jsonify({'error': '请填写收集表名称'}), 400
    if not _survey_safe_name(name):
        return jsonify({'error': '收集表名称包含非法字符'}), 400
    try:
        end_at = int(data.get('endAt') or 0)
    except Exception:
        end_at = 0
    now = _survey_now_ms()
    if end_at <= now:
        return jsonify({'error': '结束时间必须晚于当前时间'}), 400
    questions = _survey_build_questions(data.get('questions'))
    with _survey_lock:
        tasks = _survey_load_tasks()
        if any(str(t.get('name', '')).strip() == name for t in tasks):
            return jsonify({'error': '已存在同名收集表，请更换名称'}), 409
        if os.path.exists(os.path.join(SURVEY_DIR, _survey_safe_name(name))):
            return jsonify({'error': '同名文件夹已存在，请更换名称'}), 409
        task = {
            'id': uuid.uuid4().hex[:12],
            'name': name,
            'createdAt': now,
            'endAt': end_at,
            'ended': False,
            'questions': questions,
        }
        tasks.append(task)
        _survey_save_tasks(tasks)
        os.makedirs(_survey_task_dir(task), exist_ok=True)
    return jsonify({'success': True, 'task': _survey_public_task(task)})


@app.route('/api/survey/admin/edit', methods=['POST'])
def api_survey_admin_edit():
    user, err = _survey_require_admin()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    task_id = str(data.get('id', ''))
    with _survey_lock:
        tasks = _survey_load_tasks()
        task = next((t for t in tasks if str(t.get('id')) == task_id), None)
        if not task:
            return jsonify({'error': '收集表不存在'}), 404
        name = str(data.get('name', task.get('name', ''))).replace('\r', ' ').replace('\n', ' ').strip()[:60]
        if not name:
            return jsonify({'error': '请填写收集表名称'}), 400
        if not _survey_safe_name(name):
            return jsonify({'error': '收集表名称包含非法字符'}), 400
        try:
            end_at = int(data.get('endAt') or task.get('endAt') or 0)
        except Exception:
            end_at = 0
        if end_at <= 0:
            return jsonify({'error': '请设置结束时间'}), 400
        old_name = str(task.get('name', ''))
        old_dir = _survey_task_dir(task)
        probe = dict(task)
        probe['name'] = name
        new_dir = _survey_task_dir(probe)
        need_move = os.path.abspath(old_dir) != os.path.abspath(new_dir)
        if need_move and os.path.exists(new_dir):
            return jsonify({'error': '同名文件夹已存在，请更换名称'}), 409
        task['name'] = name
        task['endAt'] = end_at
        if 'questions' in data:
            task['questions'] = _survey_build_questions(data.get('questions'))
        # 重命名：同步迁移目录与其中的 json/xlsx 文件名
        if need_move:
            try:
                if os.path.isdir(old_dir):
                    os.rename(old_dir, new_dir)
                old_base = _survey_safe_name(old_name)
                new_base = _survey_safe_name(name)
                for ext in ('.json', '.xlsx'):
                    op = os.path.join(new_dir, old_base + ext)
                    np_ = os.path.join(new_dir, new_base + ext)
                    if os.path.exists(op) and not os.path.exists(np_):
                        os.rename(op, np_)
            except OSError as e:
                return jsonify({'error': '重命名收集表目录失败: ' + str(e)}), 500
        _survey_save_tasks(tasks)
    return jsonify({'success': True, 'task': _survey_public_task(task)})


@app.route('/api/survey/admin/end', methods=['POST'])
def api_survey_admin_end():
    user, err = _survey_require_admin()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    task_id = str(data.get('id', ''))
    with _survey_lock:
        tasks = _survey_load_tasks()
        task = next((t for t in tasks if str(t.get('id')) == task_id), None)
        if not task:
            return jsonify({'error': '收集表不存在'}), 404
        task['ended'] = True
        task['endedAt'] = _survey_now_ms()
        _survey_save_tasks(tasks)
    return jsonify({'success': True})


@app.route('/api/survey/admin/view')
def api_survey_admin_view():
    user, err = _survey_require_admin()
    if err:
        return err
    task_id = str(request.args.get('taskId', ''))
    task = next((t for t in _survey_load_tasks() if str(t.get('id')) == task_id), None)
    if not task:
        return jsonify({'error': '收集表不存在'}), 404
    roster = _survey_roster()
    subs = _survey_read_subs(task)
    questions = task.get('questions', [])
    rows = []
    filled = 0
    for i, nm in enumerate(roster):
        rec = subs.get(nm)
        if rec:
            filled += 1
        ans = (rec or {}).get('answers', {})
        rows.append({
            'index': i + 1,
            'name': nm,
            'filled': bool(rec),
            'answers': {q.get('id', ''): (str(ans.get(q.get('id', ''), '') or '') or (nm if q.get('id') == SURVEY_NAME_QID else '')) for q in questions},
            'updatedAt': (rec or {}).get('updatedAt', 0),
            'updatedAtText': _survey_fmt_time((rec or {}).get('updatedAt', 0)),
        })
    return jsonify({
        'task': _survey_public_task(task),
        'questions': questions,
        'rows': rows,
        'filledCount': filled,
        'total': len(roster),
    })


@app.route('/api/survey/admin/download')
def api_survey_admin_download():
    user, err = _survey_require_admin()
    if err:
        return err
    task_id = str(request.args.get('taskId', ''))
    task = next((t for t in _survey_load_tasks() if str(t.get('id')) == task_id), None)
    if not task:
        return jsonify({'error': '收集表不存在'}), 404
    roster = _survey_roster()
    subs = _survey_read_subs(task)
    questions = task.get('questions', [])
    safe = _survey_safe_name(task.get('name', 'survey'))

    from openpyxl.styles import Border, Side, Alignment, Font, PatternFill
    fen = Font(name='黑体', size=11)
    fen_b = Font(name='黑体', size=11, bold=True)
    thin = Side(style='thin', color='999999')
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    center = Alignment(horizontal='center', vertical='center')
    left_al = Alignment(horizontal='left', vertical='center', wrap_text=True)
    head_fill = PatternFill('solid', fgColor='FFDCE6F1')
    filled_fill = PatternFill('solid', fgColor='FFE2EFDA')

    wb = openpyxl.Workbook()
    try:
        wb._named_styles['Normal'].font = fen
    except Exception:
        pass
    ws = wb.active
    ws.title = '收集统计'

    headers = ['序号'] + [('真实姓名' if q.get('id') == SURVEY_NAME_QID else q.get('label', '')) for q in questions] + ['填写状态', '提交时间']
    ncols = len(headers)
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=ncols)
    c1 = ws.cell(row=1, column=1, value=str(task.get('name', '')) + '  统计表')
    c1.font = Font(name='黑体', size=14, bold=True)
    c1.alignment = center
    for col in range(1, ncols + 1):
        ws.cell(row=1, column=col).border = border

    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=ncols)
    c2 = ws.cell(row=2, column=1, value='创建时间：' + _survey_fmt_time(task.get('createdAt', 0)) + '    结束时间：' + _survey_fmt_time(task.get('endAt', 0)) + '    已填写：' + str(sum(1 for n in roster if n in subs)) + '/' + str(len(roster)))
    c2.font = fen
    c2.alignment = left_al
    for col in range(1, ncols + 1):
        ws.cell(row=2, column=col).border = border

    for ci, label in enumerate(headers, start=1):
        cell = ws.cell(row=3, column=ci, value=label)
        cell.font = fen_b
        cell.alignment = center
        cell.border = border
        cell.fill = head_fill

    r = 4
    for i, nm in enumerate(roster):
        rec = subs.get(nm)
        ans = (rec or {}).get('answers', {})
        vals = [i + 1] + [(str(ans.get(q.get('id', ''), '') or '') or (nm if q.get('id') == SURVEY_NAME_QID else '')) for q in questions] + [('已填写' if rec else '未填写'), _survey_fmt_time((rec or {}).get('updatedAt', 0))]
        for ci, v in enumerate(vals, start=1):
            cell = ws.cell(row=r, column=ci, value=v)
            cell.font = fen
            cell.border = border
            cell.alignment = center if ci in (1, ncols - 1, ncols) else left_al
            if rec:
                cell.fill = filled_fill
        r += 1

    widths = [6] + [max(12, min(38, len(str(q.get('label', ''))) + 4)) for q in questions] + [10, 18]
    from openpyxl.utils import get_column_letter
    for ci, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(ci)].width = w
    ws.freeze_panes = 'A4'

    buf = _survey_io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return send_file(buf, as_attachment=True, download_name=safe + '.xlsx',
                     mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')



# ==================== 用户列表（开发者管理，80 端口，模仿 50 端口用户列表） ====================
def _admin_users_safe():
    out = []
    for u in load_users():
        uid = u.get('id', '')
        out.append({
            'id': uid,
            'real_name': u.get('real_name', ''),
            'nickname': u.get('nickname') or '',
            'avatar_url': get_user_avatar_url(uid),
            'is_developer': bool(u.get('is_developer', False)),
        })
    return out


# ==================== 客户端设备状态上报 ====================
DEVICES_FILE = os.path.join(USER_DATA_DIR, 'devices.json')


def load_client_devices():
    data = cached_read_json(DEVICES_FILE, default=dict)
    return data if isinstance(data, dict) else {}


@app.route('/api/client/report', methods=['POST'])
def api_client_report():
    user = _survey_auth_user()
    if not user:
        return jsonify({'error': '未登录'}), 401
    data = request.get_json(silent=True) or {}
    app_version = str(data.get('app_version') or '').strip()[:64]
    computer_name = str(data.get('computer_name') or '').strip()[:128]
    uid = str(user.get('id', ''))
    devices = load_client_devices()
    prev = devices.get(uid) or {}
    devices[uid] = {
        'app_version': app_version or str(prev.get('app_version') or ''),
        'computer_name': computer_name or str(prev.get('computer_name') or ''),
        'updated_at': int(time.time()),
    }
    try:
        os.makedirs(USER_DATA_DIR, exist_ok=True)
        with open(DEVICES_FILE, 'w', encoding='utf-8') as f:
            json.dump(devices, f, ensure_ascii=False, indent=2)
        invalidate_cache(DEVICES_FILE)
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    return jsonify({'success': True})


@app.route('/api/devices/status')
def api_devices_status():
    user, err = _survey_require_admin()
    if err:
        return err
    devices = load_client_devices()
    out = []
    for u in load_users():
        uid = str(u.get('id', ''))
        dev = devices.get(uid) or {}
        out.append({
            'id': uid,
            'real_name': u.get('real_name', '') or '',
            'nickname': u.get('nickname') or '',
            'app_version': str(dev.get('app_version') or ''),
            'computer_name': str(dev.get('computer_name') or ''),
            'updated_at': int(dev.get('updated_at') or 0),
        })
    try:
        import locale
        locale.setlocale(locale.LC_COLLATE, '')
        out.sort(key=lambda x: locale.strxfrm((x.get('real_name') or x.get('nickname') or '').strip()))
    except Exception:
        out.sort(key=lambda x: (x.get('real_name') or x.get('nickname') or '').strip().lower())
    return jsonify({'success': True, 'list': out})


@app.route('/api/admin/users')
def api_admin_users():
    user, err = _survey_require_admin()
    if err:
        return err
    return jsonify(_admin_users_safe())


@app.route('/api/admin/update_user', methods=['POST'])
def api_admin_update_user():
    user, err = _survey_require_admin()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    user_id = str(data.get('user_id', ''))
    users = load_users()
    target = next((u for u in users if str(u.get('id')) == user_id), None)
    if not target:
        return jsonify({'error': '用户不存在'}), 404
    real_name = str(data.get('real_name', '')).strip() if data.get('real_name') is not None else ''
    password = data.get('password') or ''
    if real_name:
        if any(str(u.get('real_name', '')).strip() == real_name and str(u.get('id')) != user_id for u in users):
            return jsonify({'error': '真实姓名已存在'}), 400
        target['real_name'] = real_name
        if not target.get('nickname'):
            target['nickname'] = real_name
    if data.get('nickname') is not None:
        target['nickname'] = str(data.get('nickname')).strip()[:40]
    if password:
        if len(str(password)) < 6:
            return jsonify({'error': '密码长度至少 6 位'}), 400
        salt, pwd_hash = hash_password(str(password))
        target['salt'] = salt
        target['password'] = pwd_hash
    save_users(users)
    return jsonify({'success': True})


@app.route('/api/admin/users/<user_id>/developer', methods=['POST'])
def api_admin_toggle_developer(user_id):
    user, err = _survey_require_admin()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    is_dev = bool(data.get('is_developer', False))
    users = load_users()
    target = next((u for u in users if str(u.get('id')) == str(user_id)), None)
    if not target:
        return jsonify({'error': '用户不存在'}), 404
    target['is_developer'] = is_dev
    save_users(users)
    return jsonify({'success': True, 'is_developer': is_dev})


@app.route('/api/admin/delete_user', methods=['POST'])
def api_admin_delete_user():
    user, err = _survey_require_admin()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    user_id = str(data.get('user_id', ''))
    if not user_id:
        return jsonify({'error': '缺少用户ID'}), 400
    users = load_users()
    new_users = [u for u in users if str(u.get('id')) != user_id]
    if len(new_users) == len(users):
        return jsonify({'error': '用户不存在'}), 404
    save_users(new_users)
    try:
        for fname in os.listdir(AVATAR_DIR):
            if fname.startswith(user_id + '.'):
                os.remove(os.path.join(AVATAR_DIR, fname))
    except OSError:
        pass
    return jsonify({'success': True})


if __name__ == '__main__':
    print("启动上传系统，端口 80")
    app.run(host='0.0.0.0', port=80, debug=False, threaded=True)
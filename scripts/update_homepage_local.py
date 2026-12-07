#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""SQLite -> GitHub homepage JSON updater, invoked by update_homepage_local.bat.

This script lives in the GitHub repository scripts/ directory. It only writes the six
homepage JSON files through generate_github_json.py, then stages and pushes
those same paths. It never imports from Excel or touches CV/SQLite writes.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import traceback
from datetime import datetime
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
LOG_FILE = REPO_ROOT / 'logs' / 'update_homepage_local.log'

def log_line(message: str) -> None:
    LOG_FILE.parent.mkdir(exist_ok=True)
    timestamp = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    with LOG_FILE.open('a', encoding='utf-8') as fp:
        fp.write(f'[{timestamp}] {message}\n')

JSON_PATHS = [
    'data/publications.json', 'data/news.json', 'data/awards.json',
    'data/grants.json', 'data/services.json', 'data/group.json'
]


def find_manager(repo: Path, specified: str | None) -> Path:
    config_file = repo / 'update_homepage_config.json'
    cfg = {}
    if config_file.is_file():
        cfg = json.loads(config_file.read_text(encoding='utf-8-sig'))
    hint = specified or os.environ.get('ACADEMIC_MANAGER_DIR') or cfg.get('manager_dir')
    if hint:
        folder = Path(hint).expanduser()
        if not folder.is_absolute():
            folder = repo / folder
        folder = folder.resolve()
        if not (folder / 'app.py').is_file() or not (folder / 'generate_github_json.py').is_file():
            raise FileNotFoundError('指定的管理系统目录缺少 app.py 或 generate_github_json.py: ' + str(folder))
        return folder
    candidates = []
    for parent in (repo, repo.parent):
        options = [parent]
        if parent.is_dir():
            options += [p for p in parent.iterdir() if p.is_dir()]
        for folder in options:
            if (folder / 'app.py').is_file() and (folder / 'generate_github_json.py').is_file():
                candidates.append(folder.resolve())
    candidates = sorted(set(candidates))
    if len(candidates) == 1:
        return candidates[0]
    if not candidates:
        raise FileNotFoundError('未找到学术信息管理系统。请在仓库根目录的 update_homepage_config.json 设置 manager_dir。')
    raise RuntimeError('发现多个学术信息管理系统目录：' + '; '.join(str(c) for c in candidates) +
                       '\n请在 update_homepage_config.json 指定唯一 manager_dir。')


def cmd(args: list[str], cwd: Path, *, check: bool = True) -> subprocess.CompletedProcess:
    printable = ' '.join(f'"{x}"' if ' ' in x else x for x in args)
    print('> ' + printable, flush=True)
    log_line('RUN ' + printable)
    result = subprocess.run(args, cwd=str(cwd), text=True)
    log_line(f'EXIT {result.returncode}: {args[0]}')
    if check and result.returncode != 0:
        raise RuntimeError(f'执行失败（退出码 {result.returncode}）：{args[0]} {args[1] if len(args)>1 else ""}')
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='从 SQLite 更新 GitHub 主页的六个 JSON 文件')
    parser.add_argument('--repo', default=str(REPO_ROOT), help='本地 GitHub 仓库路径')
    parser.add_argument('--manager-dir', help='管理系统目录；也可以在 update_homepage_config.json 中设置')
    parser.add_argument('--dry-run', action='store_true', help='只核对数据库和记录数量，不执行 Git 操作或覆盖 JSON')
    args = parser.parse_args(argv)
    repo = Path(args.repo).expanduser().resolve()
    log_line('BEGIN repo=' + str(repo))
    if not (repo / 'index.html').is_file() or not (repo / '.git').exists():
        raise FileNotFoundError('BAT 必须放在 GitHub 个人主页仓库根目录（需要 index.html 和 .git）：' + str(repo))
    manager = find_manager(repo, args.manager_dir)
    print('[配置] GitHub 仓库:', repo, flush=True)
    print('[配置] SQLite 管理系统:', manager, flush=True)
    generator = manager / 'generate_github_json.py'
    if args.dry_run:
        cmd([sys.executable, str(generator), '--site-dir', str(repo), '--dry-run'], cwd=manager)
        print('[完成] 预览成功（未修改任何数据）')
        return 0
    print('\n[1/4] 拉取 GitHub 最新修改',flush=True)
    branch = subprocess.run(['git', 'branch', '--show-current'], cwd=str(repo),
                            text=True, stdout=subprocess.PIPE, check=True).stdout.strip()
    if not branch:
        raise RuntimeError('当前分支是 detached HEAD，请切换到正常的 Git 分支后重试。')
    cmd(['git','fetch','origin'], repo)
    cmd(['git','pull','--rebase','origin',branch], repo)
    print('\n[2/4] 从 SQLite 直接生成主页 JSON',flush=True)
    cmd([sys.executable, str(generator), '--site-dir', str(repo)], manager)
    print('\n[3/4] 提交六个 JSON 文件',flush=True)
    cmd(['git','add','--',*JSON_PATHS], repo)
    changes = cmd(['git','diff','--cached','--quiet','--',*JSON_PATHS],repo,check=False)
    if changes.returncode == 1:
        cmd(['git','commit','--only','-m','Update homepage JSON from SQLite','--',*JSON_PATHS],repo)
    elif changes.returncode == 0:
        print('[提示] 六个 JSON 内容没有变化，无需新建提交。',flush=True)
    else:
        raise RuntimeError('无法判断 Git 暂存区的变化，请检查 Git 状态。')
    print('\n[4/4] 推送至 GitHub',flush=True)
    cmd(['git','push','origin',branch],repo)
    print('\n[完成] GitHub 个人主页数据同步成功。引用次数仍由 GitHub Actions 独立更新。',flush=True)
    log_line('SUCCESS')
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
        detail = traceback.format_exc()
        try:
            log_line('FAIL: ' + detail.replace('\n', ' | '))
        except OSError:
            pass
        print('\n[错误]', exc, file=sys.stderr, flush=True)
        print('错误详情已记录：' + str(LOG_FILE), file=sys.stderr, flush=True)
        print('请保留命令窗口或将日志内容发给技术支持。', file=sys.stderr, flush=True)
        raise SystemExit(1)

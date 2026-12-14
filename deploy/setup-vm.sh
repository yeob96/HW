#!/usr/bin/env bash
# Oracle Cloud VM(Ubuntu 22.04/24.04) 처음 한 번 준비 — Docker 설치, 80/443 열기, 스왑 만들기
#
#   bash ~/HW/deploy/setup-vm.sh
#
# 끝나면 한 번 로그아웃했다가 다시 접속해야 sudo 없이 docker 를 쓸 수 있다.
set -euo pipefail

echo '== 패키지 설치 (Docker, Compose, git)'
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2 git curl nano iptables-persistent
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"

echo '== 방화벽: 80/443 열기'
# Oracle 의 Ubuntu 이미지는 iptables 가 22번 말고는 다 막아 둔다 (콘솔의 Security List 와 별개)
# 규칙은 위에서부터 보므로 맨 끝 REJECT 보다 위에 넣어야 한다 (줄 번호는 이미지마다 달라 REJECT 자리를 찾는다)
reject_at() { sudo iptables -L INPUT --line-numbers -n | awk '$2=="REJECT"{print $1; exit}'; }
open_rule() {
  if ! sudo iptables -C INPUT "$@" -j ACCEPT 2>/dev/null; then
    pos=$(reject_at)
    if [ -n "$pos" ]; then sudo iptables -I INPUT "$pos" "$@" -j ACCEPT; else sudo iptables -A INPUT "$@" -j ACCEPT; fi
  fi
}
open_rule -m state --state NEW -p tcp --dport 80
open_rule -m state --state NEW -p tcp --dport 443
open_rule -p udp --dport 443
sudo netfilter-persistent save

echo '== 스왑 2GB (Gradle 빌드가 메모리를 많이 쓴다)'
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab > /dev/null
fi

echo
echo '끝. 로그아웃 후 다시 접속한 뒤:'
echo '  cd ~/HW/deploy && cp .env.example .env && nano .env'
echo '  docker compose up -d --build'

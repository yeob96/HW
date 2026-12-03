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
for port in 80 443; do
  if ! sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport "$port" -j ACCEPT
  fi
done
if ! sudo iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null; then
  sudo iptables -I INPUT 6 -p udp --dport 443 -j ACCEPT
fi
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

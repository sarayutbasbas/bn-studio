#!/bin/zsh
set -e
umask 077
dir="$HOME/.config/studiobn-ai"
mkdir -p "$dir"
provider=openai; name=OpenAI
read -rs "key?${name} API key (hidden): "
echo
if [[ "$key" == *[[:space:]]* || ${#key} -lt 20 ]]; then
  echo "รูปแบบ API key ไม่ถูกต้อง"; exit 1
fi
if [[ "$provider" == openai && "$key" != sk-* ]]; then
  echo "กรุณาใช้ OpenAI API key ที่ขึ้นต้นด้วย sk-"
  exit 1
fi
code=$(openssl rand -hex 10)
printf '%s\n%s\n' "$key" "$code" > "$dir/$provider.tmp"
mv "$dir/$provider.tmp" "$dir/$provider"
echo "รหัสเข้าใช้ $name สำหรับ StudioBN (บันทึกไว้ในตัวจัดการรหัสผ่าน) $code"
read -r 'done?กด Enter เพื่อปิด'

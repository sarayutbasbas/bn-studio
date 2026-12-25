#!/bin/zsh
set -eu
provider=openai; name=OpenAI
file="$HOME/.config/studiobn-ai/$provider"
if [[ ! -r "$file" ]]; then
  echo "กรุณาเปิด setup-ai.command เพื่อตั้งค่า $name ก่อน"
  exit 1
fi
code=$(sed -n '2p' "$file")
if [[ ${#code} != 20 || "$code" == *[^0-9a-f]* ]]; then
  echo "รูปแบบรหัสไม่ถูกต้อง กรุณาตั้งค่าใหม่ด้วย setup-ai.command"
  exit 1
fi
printf '%s' "$code" | pbcopy
echo "คัดลอกรหัส StudioBN สำหรับ $name แล้ว วางในช่องรหัสเข้าใช้ AI ได้เลย"
read -r 'done?กด Enter เพื่อปิด'

-- 주인공 west(왼쪽) 걷기 프레임의 붉은 얼굴 픽셀을 south 프레임의 피부색으로 바꿉니다 (11/30).
-- PixelLab 원본 색은 유지하고 오류만 고친다는 규칙(docs/GRAPHICS.md 11장)에 따른 수정입니다.
-- 실행(창이 뜨지 않게 -b, 끝날 때까지 기다리게 Start-Process -Wait):
--   Aseprite.exe -b --script-param src=.local/pixellab/frames --script-param out=.local/pixellab/frames-fixed --script scripts/sprites/fix-west-skin.lua
-- 얼굴 줄(위에서 8~15px)만 바꿉니다. 손 · 옷 · 가방은 건드리지 않습니다.
local src = app.params["src"]
local out = app.params["out"]
local FACE_TOP, FACE_BOTTOM = 8, 15

-- 왼쪽: west 프레임에만 있는 붉은 · 분홍 피부색 → 오른쪽: south 걷기 프레임에 실제로 있는 피부색
local MAP = {
  ["f5475c"] = "f19074", -- 진분홍 볼 → south 볼 색
  ["f76e81"] = "f8b78d", -- 분홍 → south 중간 피부색
  ["ff9fc1"] = "f8b78d", -- 밝은 분홍 → south 중간 피부색
  ["f8a48b"] = "f8b78d", -- 연어색 → south 중간 피부색
  ["ee8269"] = "f19074", -- 주황빛 그늘 → south 볼 색
  ["e56743"] = "d56952", -- 붉은 그늘 → south 그늘
  ["e1564d"] = "d56952",
  ["b3373e"] = "bd5546", -- 검붉은 턱 · 귀 그늘 → south 어두운 그늘
  ["9f2184"] = "bd5546", -- 자주색 한 점
  ["6a1b2d"] = "9a3f42", -- 가장 어두운 붉은색 → south 가장 어두운 피부 그늘
}

local pc = app.pixelColor
local total = 0
for i = 0, 5 do
  local name = "left-walk-" .. i .. ".png"
  local img = Image{ fromFile = src .. "/" .. name }
  local changed = 0
  for y = FACE_TOP, FACE_BOTTOM do
    for x = 0, img.width - 1 do
      local c = img:getPixel(x, y)
      if pc.rgbaA(c) == 255 then
        local to = MAP[string.format("%02x%02x%02x", pc.rgbaR(c), pc.rgbaG(c), pc.rgbaB(c))]
        if to then
          img:drawPixel(x, y, pc.rgba(tonumber(to:sub(1, 2), 16), tonumber(to:sub(3, 4), 16), tonumber(to:sub(5, 6), 16), 255))
          changed = changed + 1
        end
      end
    end
  end
  img:saveAs(out .. "/" .. name)
  print(name .. ": " .. changed .. "px")
  total = total + changed
end
print("total: " .. total .. "px")

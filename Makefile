-include .deck

DECK_HOST     ?= deck@steamdeck.lan
STEAM_USER_ID ?=
STEAM_GAME_ID ?=

GRID_DIR = /home/deck/.local/share/Steam/userdata/$(STEAM_USER_ID)/config/grid

.PHONY: assets build next preview bump release deploy deploy-art logs

assets:
	rm -f steam-assets/*.png steam-assets/*.jpg
	convert -size 3840x1240 xc:'#0d0d1a' \
	  -fill 'rgba(160,0,255,0.15)' -draw 'circle 2200,800 2900,800' \
	  -fill 'rgba(100,0,200,0.10)' -draw 'circle 900,400 1600,400' \
	  steam-assets/background.png
	convert steam-assets/background.png steam-assets/background.jpg
	convert -size 256x256 xc:none \
	  -fill '#cc0000' -draw 'roundrectangle 8,8 248,248 30,30' \
	  -fill white -draw 'polygon 80,60 80,196 196,128' \
	  steam-assets/icon.png
	convert -size 600x900 xc:'#0d0d1a' \
	  -fill 'rgba(160,0,255,0.15)' -draw 'circle 300,450 600,450' \
	  -fill 'rgba(100,0,200,0.10)' -draw 'circle 100,200 350,200' \
	  -fill '#cc0000' -draw 'roundrectangle 230,290 370,430 18,18' \
	  -fill white -draw 'polygon 272,320 272,400 340,360' \
	  -font DejaVu-Sans-Bold -pointsize 68 -fill white \
	  -gravity Center -annotate +0+60 'DECKTUBE' \
	  -font DejaVu-Sans-Bold -pointsize 22 -fill '#888888' \
	  -gravity Center -annotate +0+120 'YouTube for Steam Deck' \
	  steam-assets/cover.png
	convert steam-assets/cover.png steam-assets/cover.jpg
	convert -size 920x430 xc:'#0d0d1a' \
	  -fill 'rgba(160,0,255,0.15)' -draw 'circle 460,215 760,215' \
	  -fill 'rgba(100,0,200,0.10)' -draw 'circle 100,100 400,100' \
	  -fill '#cc0000' -draw 'roundrectangle 400,95 520,215 16,16' \
	  -fill white -draw 'polygon 436,121 436,189 494,155' \
	  -font DejaVu-Sans-Bold -pointsize 72 -fill white \
	  -gravity Center -annotate +0+72 'DECKTUBE' \
	  -font DejaVu-Sans-Bold -pointsize 22 -fill '#888888' \
	  -gravity Center -annotate +0+115 'YouTube for Steam Deck' \
	  steam-assets/wide_cover.png
	convert steam-assets/wide_cover.png steam-assets/wide_cover.jpg
	convert -size 1280x218 xc:none \
	  -fill '#cc0000' -draw 'roundrectangle 10,10 208,208 24,24' \
	  -fill white -draw 'polygon 58,44 58,174 174,109' \
	  -font DejaVu-Sans-Bold -pointsize 130 -fill white \
	  -annotate +230+168 'DECKTUBE' \
	  steam-assets/logo.png
	mkdir -p build
	convert steam-assets/icon.png -resize 512x512 build/icon.png

build:
	npm run build:electron

# Explicit `make bump major|minor|patch` overrides; bare `make bump` lets git-cliff
# derive the next version from conventional commits since the last tag.
_BUMP_TYPE := $(filter major minor patch,$(MAKECMDGOALS))

next:
	@git-cliff --bumped-version

preview:
	@git-cliff --unreleased --bump

bump:
	npm run build
	if [ -n "$(_BUMP_TYPE)" ]; then \
	  npm version $(_BUMP_TYPE) --no-git-tag-version; \
	else \
	  VER=$$(git-cliff --bumped-version) && npm version "$${VER#v}" --no-git-tag-version; \
	fi
	VER=$$(node -p "require('./package.json').version") && \
	git-cliff --tag "v$$VER" -o CHANGELOG.md && \
	jj commit package.json package-lock.json CHANGELOG.md -m "$$VER" && \
	git tag -a "v$$VER" -m "DeckTube v$$VER" "$$(jj log -r @- --no-graph -T commit_id)"
	npm run build:electron

release: bump
	jj git push && git push origin --tags

major minor patch:
	@:

deploy: build
	cp "$$(ls -1t release/DeckTube-*.AppImage | head -1)" release/DeckTube.AppImage
	scp release/DeckTube.AppImage $(DECK_HOST):/home/deck/DeckTube.AppImage

deploy-art:
	@test -n "$(STEAM_USER_ID)" || (echo "STEAM_USER_ID is required"; exit 1)
	@test -n "$(STEAM_GAME_ID)" || (echo "STEAM_GAME_ID is required"; exit 1)
	ssh $(DECK_HOST) 'rm -f ~/.local/share/Steam/appcache/librarycache/$(STEAM_GAME_ID)*'
	scp steam-assets/cover.png      $(DECK_HOST):$(GRID_DIR)/$(STEAM_GAME_ID)p.png
	scp steam-assets/cover.jpg      $(DECK_HOST):$(GRID_DIR)/$(STEAM_GAME_ID)p.jpg
	scp steam-assets/wide_cover.png $(DECK_HOST):$(GRID_DIR)/$(STEAM_GAME_ID).png
	scp steam-assets/wide_cover.jpg $(DECK_HOST):$(GRID_DIR)/$(STEAM_GAME_ID).jpg
	scp steam-assets/icon.png       $(DECK_HOST):$(GRID_DIR)/$(STEAM_GAME_ID)_icon.png
	scp steam-assets/logo.png       $(DECK_HOST):$(GRID_DIR)/$(STEAM_GAME_ID)_logo.png
	scp steam-assets/background.png $(DECK_HOST):$(GRID_DIR)/$(STEAM_GAME_ID)_hero.png
	scp steam-assets/background.jpg $(DECK_HOST):$(GRID_DIR)/$(STEAM_GAME_ID)_hero.jpg
	@echo "Art deployed. Restart Steam on the Deck for changes to take effect."

logs:
	ssh $(DECK_HOST) 'cat ~/.config/decktube/decktube.log'

gate:
	substrate-engine gate

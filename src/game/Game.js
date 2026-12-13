import { Config } from './configs/Config.js';
import { Util } from './Util.js';
import { messages } from './Messages.js';
import { AssetConfig } from './configs/AssetConfig.js';
import { Menu } from './Menu.js';
import { FinishedLevel, FinishedLastLevel } from './LevelFinish.js';

class Preload extends Phaser.Scene {
    preload() {
        for (const image of AssetConfig.images) {
            this.load.image(image.key, image.path);
        }

        for (const sound of AssetConfig.audio) {
            this.load.audio(sound.key, sound.path);
        }

        for (const sheet of AssetConfig.spritesheets) {
            this.load.spritesheet(sheet.key, sheet.path, {
                frameWidth: sheet.frameWidth,
                frameHeight: sheet.frameHeight
            });
        }

        for (const tilemap of AssetConfig.tilemaps) {
            this.load.tilemapTiledJSON(tilemap.key, tilemap.path);
        }
    }

    create() {
        const initialVolume = Config.elementSettings.initialSliderValue;
        const audio = {
            music: this.sound.add('theme', { loop: true }),
            jumpsound: this.sound.add('jumpsound'),
            stageclear: this.sound.add('clear'),
            death: this.sound.add('lose'),
            fire: this.sound.add('fireball'),
            pop: this.sound.add('pop'),
            coinsound: this.sound.add('coinsound'),
            explosionSound: this.sound.add('small-explosion'),
        };

        Object.values(audio).forEach(sound => sound.setVolume(initialVolume));
        this.registry.set('audio', audio);
        this.registry.set('volume', initialVolume);

        this.anims.create({
            key: Config.player.frames.framesName,
            frames: this.anims.generateFrameNumbers('mario', { frames: Config.player.frames.walkingAnimation }),
            frameRate: Config.player.frames.frameRate
        });

        this.anims.create({
            key: Config.goomba.frames.framesName,
            frames: this.anims.generateFrameNumbers('goomba', { frames: Config.goomba.frames.walkingAnimation }),
            frameRate: Config.goomba.frames.frameRate
        });

        this.anims.create({
            key: Config.breakingIce.frames.framesName,
            frames: this.anims.generateFrameNumbers('breaking-ice', { frames: Config.breakingIce.frames.breakingAnimation }),
            frameRate: Config.breakingIce.frames.frameRate,
            repeat: Config.breakingIce.frames.repeat,
            hideOnComplete: false
        });
        this.anims.create({
            key: Config.explosion.frames.framesName,
            frames: this.anims.generateFrameNumbers('explosion', { frames: Config.explosion.frames.explosionAnimation }),
            frameRate: Config.explosion.frames.frameRate,
            repeat: Config.explosion.frames.repeat,
            hideOnComplete: true
        });

        this.scene.start(Config.startScene);
    }
}

class BaseLevel extends Phaser.Scene {
    init(data = {}) {
        this.currentLevel = data.levelId ?? Config.startCurrentLevel;
        this.currentLevelName = levels[this.currentLevel - 1].name;
        this.fails = data.fails ?? 0;
        this.totalFails = data.totalFails ?? 0;
        this.gameTime = data.gameTime ?? 0;
        this.jumps = 0;

        this.score = 0;
        this.coinsAmount = 0;
        this.totalPossibleCoinsInLevel = 0;
        this.totalPossiblePointsInLevel = 0;
        this.lastfire = 0;
        this.fireAnimUntil = 0;
        this.counter = 0;
        this.maxFireballs = Config.fire.maxFireballs;
        this.isMovingLeft = false;
        this.isMovingRight = false;
        this.isJump = false;
        this.isFire = false;
        this.isDying = false;
        this.isExploding = false;
        this.isFinishing = false;
        this.isSettingsMenuActive = Config.elementSettings.isSettingsMenuInitiallyActive;
        this.snowflakes = [];
    }

    // TODO extract url
    preload() {
        if (!this.textures.exists('snowflake')) {
            const graphics = this.add.graphics();
            graphics.fillStyle(Config.snowflake.colorHex, 1);
            graphics.fillCircle(8, 8, 8);
            graphics.generateTexture('snowflake', 16, 16);
            graphics.destroy();
        }

        if (!this.rexUI) {
            this.load.scenePlugin({
                key: 'rexuiplugin',
                url: 'game/assets/phaser/rexuiplugin.min.js',
                sceneKey: 'rexUI'
            });
        }
    }

    getBackgroundTextures() {
        return { sky: 'clouds', middle: 'bushes', foreground: 'trees' };
    }

    create() {
        this.audio = this.registry.get('audio');
        this.sliderValue = this.registry.get('volume') ?? Config.elementSettings.initialSliderValue;

        if (!this.audio.music.isPlaying) { this.audio.music.play(); }
        this.map = this.make.tilemap({ key: this.currentLevelName });

        // Background
        const bgTextures = this.getBackgroundTextures();
        this.skyLayer = this.add.tileSprite(0, 0, this.map.widthInPixels, this.map.heightInPixels, bgTextures.sky).setOrigin(0, 0);
        this.middleLayer = this.add.tileSprite(0, this.map.heightInPixels - 540, this.map.widthInPixels, 640, bgTextures.middle).setOrigin(0, 0);
        this.foregroundLayer = this.add.tileSprite(0, this.map.heightInPixels - 480, this.map.widthInPixels, 480, bgTextures.foreground).setOrigin(0, 0);

        // Layer creation
        const floorTiles = this.map.addTilesetImage('mariotiles');
        this.floorLayer = this.map.createLayer('boden', floorTiles, 0, 0);
        this.floorLayer.setCollisionBetween(1, 400);
        this.backgroundLayer = this.map.createLayer('hintergrund', floorTiles, 0, 0);
        this.enemyLayer = this.map.createLayer('enemy', floorTiles, 0, 0);
        this.enemyLayer.setCollisionBetween(1, 400); // It is possible to collide with all enemy layer

        // World border
        this.physics.world.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels, true, true, false, false);

        // Player settings
        this.mario = this.map.createFromObjects('gameobjects', {
            name: 'mario',
            key: 'mario',
        })[0];

        this.physics.world.enable(this.mario);
        this.mario.setDepth(1);
        this.mario.body.setCollideWorldBounds(Config.player.collideWithWorldBounds);
        this.mario.setScale(Config.player.scaleX, Config.player.scaleY);
        this.mario.body.setSize(Config.player.sizeX, Config.player.sizeY);
        this.mario.setFlipX(Config.player.initialFlip);
        this.mario.body.setMaxVelocity(Config.player.maxVelocityX, Config.player.maxVelocityY); // the player will fall through platforms if gravity is accelerating it to more than 1000px/s
        this.mario.colliders = {};

        // Camera
        this.camera = this.cameras.main;
        this.camera.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels);
        this.camera.startFollow(this.mario, true, 0.05, 0.05);

        // Hotkeys
        this.cursors = this.input.keyboard.createCursorKeys();
        this.hotkeys = this.input.keyboard.addKeys({
            left: 'A',
            right: 'D',
            jump: 'W',
            shoot1: 'F',
            shoot2: 'M',
            jump2: 'SPACE',
            cheat: 'N'
        });

        // Collision handling
        this.mario.colliders.floorLayerCollider = this.physics.add.collider(this.mario, this.floorLayer);
        this.mario.colliders.enemyLayerCollider = this.physics.add.collider(this.mario, this.enemyLayer, () => this.playerDie(true), null, this);

        this.createMainButtons();
        if (!this.sys.game.device.os.desktop || (this.sys.game.device.os.desktop && Config.elementSettings.showMobileButtonsOnDesktop)) this.createMobileButtons();
        this.initializeObjectLayer();
        this.createTexts();

        // Snowflakes handling
        if (Config.snowyLevels.includes(this.currentLevelName) || Config.showSnow) {
            this.time.addEvent({
                delay: Config.snowflake.createDelayMs,
                callback: this.createSnowflake,
                callbackScope: this,
                loop: true
            });
        }

        // Game Time Handling
        this.gameTimerEvent = this.time.addEvent({
            delay: 1000,
            callback: this.onTimerTick,
            callbackScope: this,
            loop: true
        });
    }

    update() {
        const movingLeft = !this.isDying && (this.cursors.left.isDown || this.hotkeys.left.isDown || this.isMovingLeft);
        const movingRight = !this.isDying && !movingLeft && (this.cursors.right.isDown || this.hotkeys.right.isDown || this.isMovingRight);

        if (movingLeft) {
            this.mario.setFlipX(!Config.player.initialFlip);
            this.mario.body.setVelocityX(Config.player.moveLeftVelocity);
        } else if (movingRight) {
            this.mario.setFlipX(Config.player.initialFlip);
            this.mario.body.setVelocityX(Config.player.moveRightVelocity);
        } else {
            this.mario.body.setVelocityX(0);
        }

        if (!this.isDying) {
            if (Config.player.cheat && this.hotkeys.cheat.isDown) {
                this.fly();
            }

            if (Phaser.Input.Keyboard.JustDown(this.hotkeys.jump) || Phaser.Input.Keyboard.JustDown(this.hotkeys.jump2) || Phaser.Input.Keyboard.JustDown(this.cursors.up)) {
                this.jump();
            }

            if (this.hotkeys.shoot1.isDown || this.hotkeys.shoot2.isDown || this.isFire) {
                this.shoot();
            }

            if (this.mario.body.y > this.map.heightInPixels) {
                this.playerDie(false);
            }
        }

        if (!this.isDying) {
            const isGrounded = this.onFloor() || this.mario.body.touching.down;

            if (this.time.now < this.fireAnimUntil) {
                this.mario.anims.stop();
                this.mario.setFrame(Config.player.frames.fireFrame);
            } else if (!isGrounded) {
                this.mario.anims.stop();
                this.mario.setFrame(Config.player.frames.jumpFrame);
            } else if (movingLeft || movingRight) {
                this.mario.anims.play(Config.player.frames.framesName, true);
            } else {
                this.mario.anims.stop();
                this.mario.setFrame(Config.player.frames.standingStillFrame);
            }
        }

        // parallax
        this.middleLayer.x = this.camera.scrollX * 0.5;
        this.foregroundLayer.x = this.camera.scrollX * 0.3;
        this.skyLayer.x = this.camera.scrollX * 0.8;

        for (const bullet of this.bullets) {
            if (bullet?.active && bullet.data?.values) {
                const setbackX = bullet.data.values.bullet_setback_x;
                const setbackY = bullet.data.values.bullet_setback_y;

                let shouldSetback = false;

                // Check X direction
                if (setbackX !== undefined && setbackX !== -1) {
                    if (bullet.body.velocity.x > 0) {
                        shouldSetback = bullet.x >= setbackX;
                    } else if (bullet.body.velocity.x < 0) {
                        shouldSetback = bullet.x <= setbackX;
                    }
                }

                // Check Y direction (if X didn't trigger)
                if (!shouldSetback && (setbackY !== undefined && setbackY !== -1)) {
                    if (bullet.body.velocity.y > 0) {
                        shouldSetback = bullet.y >= setbackY;
                    } else if (bullet.body.velocity.y < 0) {
                        shouldSetback = bullet.y <= setbackY;
                    }
                }

                if (shouldSetback) {
                    bullet.setPosition(bullet.startingX, bullet.startingY);
                }
            }
        }

        for (const goomba of this.goombas) {
            if (goomba?.active && !goomba.hit) {
                goomba.anims.play(Config.goomba.frames.framesName, true);
            }
        }

        this.snowflakes = this.snowflakes.filter(snowflake => {
            if (snowflake.y >= this.map.heightInPixels) {
                snowflake.destroy();
                return false;
            }
            return true;
        });

        for (let i = this.breakingIces.length - 1; i >= 0; i--) {
            const breakingIce = this.breakingIces[i];
            this.handleBreakingIce(breakingIce);
            if (!breakingIce.active) {
                this.breakingIces.splice(i, 1);
            }
        }
    }

    onTimerTick() {
        this.gameTime++;
        this.gameTimeText.setText(messages.gametime.replace("{0}", Util.formatTime(this.gameTime)));
    }

    createSnowflake() {
        const x = Phaser.Math.Between(0, this.map.widthInPixels);
        const y = 0;
        const scale = Phaser.Math.FloatBetween(Config.snowflake.scaleMin, Config.snowflake.scaleMax);
        const alpha = Phaser.Math.FloatBetween(Config.snowflake.alphaMin, Config.snowflake.alphaMax);
        const speed = Phaser.Math.Between(Config.snowflake.speedMin, Config.snowflake.speedMax);
        const drift = Phaser.Math.Between(Config.snowflake.driftMin, Config.snowflake.driftMax);

        const snowflake = this.add.sprite(x, y, 'snowflake');
        this.physics.world.enable(snowflake);

        snowflake.setScale(scale);
        snowflake.body.setAllowGravity(false);
        snowflake.setAlpha(alpha);
        snowflake.body.setVelocity(drift, speed);

        // spinning 360 degrees instead of falling down just with drifting
        this.tweens.add({
            targets: snowflake,
            angle: Config.snowflake.spinningAngle,
            duration: Phaser.Math.Between(Config.snowflake.spinningDurationMin, Config.snowflake.spinningDurationMax),
            repeat: -1
        });

        this.snowflakes.push(snowflake);
    }

    createText(x, y, text, fontSize, fillColor, stroke, strokeThickness, fontStyle = "normal") {
        return this.add.text(x, y, text, { fontSize: fontSize, fill: fillColor, stroke: stroke, strokeThickness: strokeThickness, fontStyle: fontStyle }).setScrollFactor(0);
    }

    createMainButtons() {
        const canvasWidth = Config.canvas.width;
        const buttonWidth = Config.elementSettings.generalButtonWidth;
        const buttonHeight = Config.elementSettings.generalButtonHeight;
        const gap = Config.elementSettings.gapBetweenButtons;

        const buttonX = canvasWidth - buttonWidth / 2 - gap; // Right-aligned with padding
        let buttonY = buttonHeight / 2 + gap; // Starts with a top padding

        if (!this.sys.game.device.os.desktop || (this.sys.game.device.os.desktop && Config.elementSettings.showFullscreenButtonOnDesktop)) {
            this.fullscreenButton = this.createButton(buttonX - buttonWidth - gap, buttonY, 'fullscreenbutton', Config.hovercolor, false, true, () => this.toggleFullscreenMode());
        }

        const settingsButton = this.createButton(buttonX, buttonY, 'settingsbutton', 0xA1A1A1, false, true, () => this.toggleSettingsMenu(false));
        buttonY += settingsButton.height + gap;

        this.reloadGameButton = this.createButton(buttonX, buttonY, 'reloadbutton', Config.hovercolor, false, true, () => this.restartGame());
        buttonY += this.reloadGameButton.height + gap;

        this.homeButton = this.createButton(buttonX, buttonY, 'menubutton', Config.hovercolor, false, true, () => this.stopGame());
        buttonY += this.homeButton.height + gap + 70;

        // https://rexrainbow.github.io/phaser3-rex-notes/docs/site/ui-overview/
        let alreadyInitialized = false;
        this.volumeSlider = this.rexUI.add.slider({
            x: buttonX,
            y: buttonY,
            width: Config.elementSettings.sliderWidth,
            height: Config.elementSettings.sliderHeight,
            orientation: 'y',
            value: 1 - this.sliderValue,

            track: {
                width: 1, height: 1,
                radius: 5,
                color: 0x333333, alpha: 1,
                shape: 'rectangle'
            },

            thumb: {
                width: 10, height: 10,
                radius: 10,
                color: 0x000000, alpha: 1,
                shape: 'rectangle'
            },

            space: {
                left: 4,
                right: 4,
            },

            input: 'pan',
            valuechangeCallback: (value) => {
                if (alreadyInitialized) {
                    this.updateAudioVolumes(1 - value);
                }
            },
        }).layout();
        this.volumeSlider.setScrollFactor(0);
        alreadyInitialized = true;

        this.sliderPlus = this.createText(this.volumeSlider.x, this.volumeSlider.y - this.volumeSlider.height, '+', '28px', '#000', '#000', 1);
        this.sliderPlus.setOrigin(0.5, -1.1);

        this.sliderMinus = this.createText(this.volumeSlider.x, this.volumeSlider.y + this.volumeSlider.height, '-', '28px', '#000', '#000', 1);
        this.sliderMinus.setOrigin(0.5, 2);

        this.toggleSettingsMenu(true);
    }

    createMobileButtons() {
        const jumpbutton = this.createButton(Config.canvas.width - 70, Config.canvas.height - 70, 'jumpbutton', 0x000000, true, false, () => { this.jump(); this.isJump = true; }, () => { this.isJump = false; });
        this.createButton(jumpbutton.x - jumpbutton.width - 35, Config.canvas.height - 70, 'firebutton', 0x000000, true, false, () => { this.shoot(); this.isFire = true; }, () => { this.isFire = false; });

        // Left + Right Button
        const leftButton = this.createButton(Config.leftRightButtonPosition, Config.canvas.height - 70, 'leftbutton', 0x000000, true, false, () => { this.isMovingLeft = true; }, () => { this.isMovingLeft = false; });
        this.createButton(Config.leftRightButtonPosition + leftButton.width, Config.canvas.height - 70, 'rightbutton', 0x000000, true, false, () => { this.isMovingRight = true; }, () => { this.isMovingRight = false; });
    }

    createButton(x, y, texture, tintColor, showTintForPointerClick, showTintForPointerOver, onClick, onClickFinished = null) {
        const button = this.add.sprite(x, y, texture).setInteractive();
        button.setScrollFactor(0);
        button.on('pointerdown', onClick);

        if (tintColor != null && showTintForPointerClick) {
            button.on('pointerdown', function () { this.setTint(tintColor); });
            button.on('pointerup', function () { this.clearTint(); });
            button.on('pointerout', function () { this.clearTint(); });
        }

        if (tintColor != null && showTintForPointerOver) {
            button.on('pointerover', function () { this.setTint(tintColor); });
            button.on('pointerout', function () { this.clearTint(); });
        }

        if (onClickFinished) {
            button.on('pointerup', onClickFinished);
            button.on('pointerout', onClickFinished);
        }

        return button;
    }

    initializeObjectLayer() {
        const whiteplatforms = this.createPlatformsAndAddTweens(this.map, 'white', 0);
        const brownplatforms = this.createPlatformsAndAddTweens(this.map, 'brown', 1);

        this.platforms = this.physics.add.group({ immovable: true, allowGravity: false });
        this.platforms.addMultiple(whiteplatforms);
        this.platforms.addMultiple(brownplatforms);

        const bulletsNormal = this.map.createFromObjects('gameobjects', {
            name: 'bullet',
            key: 'bullet',
        });

        const bulletsRed = this.map.createFromObjects('gameobjects', {
            name: 'bullet-red',
            key: 'bullet-red',
        });

        this.bullets = [...bulletsNormal, ...bulletsRed];

        for (const bullet of this.bullets) {
            this.physics.world.enable(bullet);
            bullet.body.allowGravity = false;
            bullet.body.immovable = true;

            bullet.startingX = bullet.x;
            bullet.startingY = bullet.y;
            bullet.setDepth(1);

            if (bullet.data?.values) bullet.body.setVelocity(bullet.data.values.velocity_x ?? 0, bullet.data.values.velocity_y ?? 0);

            this.totalPossiblePointsInLevel += Config.bullet.bulletHitPoints;
        }

        const finishFlags = this.map.createFromObjects('gameobjects', {
            name: 'flag',
            key: 'flag',
        });

        const fakeFinishFlags = this.map.createFromObjects('gameobjects', {
            name: 'fake-flag',
            key: 'flag',
        });

        const allFlags = [...finishFlags, ...fakeFinishFlags];

        for (const flag of allFlags) {
            this.physics.world.enable(flag);
            flag.body.allowGravity = false;
            flag.body.immovable = true;
        }

        this.coins = this.map.createFromObjects('gameobjects', {
            name: 'coin',
            key: 'coins',
        });

        for (const coin of this.coins) {
            this.physics.world.enable(coin);
            coin.body.setBounceY(Phaser.Math.FloatBetween(Config.coins.minBounce, Config.coins.maxBounce));
            coin.body.setCircle(Config.coins.circleRadius);
            coin.setScale(Config.coins.scale);
            this.totalPossiblePointsInLevel += Config.coins.coinPoints;
            this.totalPossibleCoinsInLevel++;
        }

        this.breakingIces = this.map.createFromObjects('gameobjects', {
            name: 'breaking-ice',
            key: 'breaking-ice'
        });

        for (const breakingIce of this.breakingIces) {
            this.physics.world.enable(breakingIce);
            breakingIce.active = true;
            breakingIce.body.allowGravity = false;
            breakingIce.body.immovable = true;
            breakingIce.setFrame(Config.breakingIce.frames.initialFrame);
            breakingIce.timeoutActive = false;
            breakingIce.startTime = null;
        }

        this.goombas = this.map.createFromObjects('gameobjects', {
            name: 'goomba',
            key: 'goomba',
        });

        for (const goomba of this.goombas) {
            this.physics.world.enable(goomba);
            goomba.body.setCollideWorldBounds(Config.goomba.collideWithWorldBounds);
            goomba.body.setCircle(Config.goomba.circleRadius);
            goomba.body.setOffset(Config.goomba.offsetX, Config.goomba.offsetY);
            goomba.setScale(Config.goomba.scaleX, Config.goomba.scaleY);
            goomba.setFlipX(Config.goomba.initialFlip);
            goomba.active = true;
            goomba.hit = false;
            goomba.body.setVelocityX(Config.goomba.velocityX);
            this.totalPossiblePointsInLevel += Config.goomba.goombaHitPoints;
        }

        this.goombaWalls = this.map.createFromObjects('gameobjects', {
            name: 'wall',
        });

        for (const goombaWall of this.goombaWalls) {
            this.physics.world.enable(goombaWall);
            goombaWall.body.immovable = true;
            goombaWall.body.allowGravity = false;
            goombaWall.visible = false;
        }

        this.physics.add.overlap(this.mario, finishFlags, this.handleFinish, null, this);
        this.physics.add.overlap(this.mario, fakeFinishFlags, this.handleExplosionDying, null, this);
        this.physics.add.overlap(this.mario, this.goombas, this.handleGoombaHit, null, this);
        this.physics.add.overlap(this.mario, this.coins, this.collectCoins, null, this);
        this.physics.add.collider(this.goombas, this.goombaWalls, this.handleGoombaWallCollision, null, this);

        this.mario.colliders.bulletsNormalCollider = this.physics.add.overlap(this.mario, bulletsNormal, () => this.playerDie(true), null, this);
        this.mario.colliders.bulletsRedCollider = this.physics.add.overlap(this.mario, bulletsRed, this.handleExplosionDying, null, this);
        this.mario.colliders.platformsCollider = this.physics.add.collider(this.mario, this.platforms, this.mptouchedown, null, this);
        this.mario.colliders.iceCollider = this.physics.add.collider(this.mario, this.breakingIces);

        this.physics.add.collider(this.goombas, this.floorLayer);
        this.physics.add.collider(this.coins, this.floorLayer);
        this.physics.add.collider(this.coins, this.breakingIces);
        this.physics.add.collider(this.coins, this.enemyLayer);
    }

    createPlatformsAndAddTweens(map, objectName, frameIndex) {
        const platforms = map.createFromObjects('gameobjects', {
            name: objectName,
            key: 'platforms',
            frame: frameIndex
        });

        for (const platform of platforms) {
            const values = platform.data.values;
            this.tweens.add({
                targets: platform,
                y: values.y_end_height,
                duration: values.duration,
                ease: values.ease,
                yoyo: values.yoyo,
                repeat: values.repeat,
            });
        }

        return platforms;
    }

    createTexts() {
        this.scoreText = this.createText(16, 16, messages.score_message.replace("{0}", this.score).replace("{1}", this.totalPossiblePointsInLevel), '22px', '#000', '#000', 0, "bold");
        this.gameTimeText = this.createText(16, 40, messages.gametime.replace("{0}", Util.formatTime(this.gameTime)), '22px', '#000', '#000', 0, "bold");
        this.coinsText = this.createText(16, 64, messages.coins_message.replace("{0}", this.coinsAmount).replace("{1}", this.totalPossibleCoinsInLevel), '22px', '#000', '#000', 0, "bold");
        this.failsText = this.createText(16, 88, messages.failscounter_message + this.fails, '22px', '#000', '#000', 0, "bold");
    }

    handleBreakingIce(breakingIce) {
        if (!breakingIce.active) return;

        const iceAnimsConfig = Config.breakingIce.frames;
        const iceStartingX = breakingIce.x - breakingIce.displayWidth / 2;
        const iceStartingY = breakingIce.y - breakingIce.displayHeight / 2;
        const iceEndingX = iceStartingX + breakingIce.displayWidth;

        const marioStartingX = this.mario.x - this.mario.body.width / 2;
        const marioEndingX = marioStartingX + this.mario.body.width;
        const mariobottomY = this.mario.y + this.mario.body.height / 2;

        const isOnIceY = Math.abs(mariobottomY - iceStartingY) < Config.breakingIce.toleranceYDifference;
        const isOverlappingX = marioEndingX > iceStartingX && marioStartingX < iceEndingX;

        if (isOnIceY && isOverlappingX) {
            if (!breakingIce.timeoutActive) {
                breakingIce.timeoutActive = true;
                breakingIce.startTime = this.time.now;
            }

            if (!breakingIce.anims.isPlaying && !breakingIce.animationComplete) {
                breakingIce.anims.play(Config.breakingIce.frames.framesName);

                breakingIce.once('animationcomplete', () => {
                    breakingIce.animationComplete = true;
                    breakingIce.setFrame(iceAnimsConfig.breakingAnimation.at(-1));
                });
            }

            const timeElapsed = this.time.now - breakingIce.startTime;
            const animationDuration = (iceAnimsConfig.breakingAnimation.length / iceAnimsConfig.frameRate) * 1000;
            const additionalWaitTime = (1 / iceAnimsConfig.frameRate) * iceAnimsConfig.additionalWaitTimeMultiplier;
            const totalTimeNeeded = animationDuration + additionalWaitTime;

            if (timeElapsed >= totalTimeNeeded) {
                breakingIce.destroy();
            }
        } else {
            breakingIce.anims.stop();
            breakingIce.setFrame(Config.breakingIce.frames.initialFrame);
            breakingIce.timeoutActive = false;
            breakingIce.startTime = null;
            breakingIce.animationComplete = false;
        }
    }

    toggleSettingsMenu(initialToggle = false) {
        const toggleableElements = [this.volumeSlider, this.homeButton, this.reloadGameButton, this.sliderMinus, this.sliderPlus];

        const setVisibility = (isVisible) => {
            toggleableElements.forEach(element => element.setVisible(isVisible));
        };

        if (initialToggle) {
            const isVisible = Config.elementSettings.isSettingsMenuInitiallyActive;
            setVisibility(isVisible);
            this.isSettingsMenuActive = isVisible;
        } else {
            setVisibility(!this.isSettingsMenuActive);
            this.isSettingsMenuActive = !this.isSettingsMenuActive;
        }
    }

    shoot() {
        if (this.time.now > this.lastfire && this.maxFireballs > 0) {
            this.lastfire = this.time.now + Config.fire.delay;
            this.fireAnimUntil = this.lastfire;

            let fireball;
            if (this.mario.flipX) {
                fireball = this.physics.add.sprite(this.mario.x - 20, this.mario.y, 'fireball');
                fireball.setVelocity(-Config.fire.fireballVelocityX, Config.fire.fireballVelocityY);
            } else {
                fireball = this.physics.add.sprite(this.mario.x + 20, this.mario.y, 'fireball');
                fireball.setVelocity(Config.fire.fireballVelocityX, Config.fire.fireballVelocityY);
            }

            fireball.body.allowGravity = true;
            fireball.body.setCircle(Config.fire.circleRadius);
            this.maxFireballs--;
            this.audio.fire.play();

            this.physics.add.collider(fireball, this.platforms, this.mptouchedown, null, this);
            this.physics.add.collider(fireball, this.floorLayer);
            this.physics.add.collider(fireball, this.breakingIces);
            this.physics.add.collider(fireball, this.enemyLayer);
            this.physics.add.collider(fireball, this.coins);
            this.physics.add.overlap(fireball, this.bullets, this.destroyEnemy, null, this);
            this.physics.add.overlap(fireball, this.goombas, this.destroyEnemy, null, this);

            fireball.lifespanTimer = this.time.delayedCall(Config.fire.lifespan, () => {
                this.destroyFireball(fireball);
            }, [], this);
        }
    }

    destroyFireball(fireball) {
        if (!fireball?.active) return;

        fireball.lifespanTimer?.remove();
        fireball.destroy();
        this.maxFireballs = Math.min(this.maxFireballs + 1, Config.fire.maxFireballs);
    }

    removeMarioColliders() {
        for (const collider of Object.values(this.mario.colliders)) {
            this.physics.world.removeCollider(collider);
        }
    }

    playerDie(showDieAnimation = true) {
        if (this.isDying) return;

        this.audio.music.stop();
        this.audio.death.play();

        if (showDieAnimation) {
            this.mario.anims.stop(Config.player.frames.framesName);
            this.mario.setFrame(6);
            this.isDying = true;

            this.removeMarioColliders();

            this.time.delayedCall(1650, () => {
                this.incrementFails();
                this.restartGame();
            }, [], this);
        } else {
            this.incrementFails();
            this.restartGame();
        }
    }

    restartGame() {
        this.audio.music.stop();
        this.scene.restart({
            levelId: this.currentLevel,
            fails: this.fails,
            totalFails: this.totalFails,
            gameTime: this.gameTime,
        });
    }

    stopGame() {
        this.audio.music.stop();
        this.gameTimerEvent?.remove();
        this.scene.start('menu');
    }

    handleFinish() {
        if (this.isDying || this.isFinishing) return;
        this.isFinishing = true;

        const nextLevelId = this.currentLevel + 1;
        const updatedTotalFails = this.totalFails + this.fails;
        this.gameTimerEvent?.remove();

        if (nextLevelId <= levels.length) {
            const nextSceneKey = levels[nextLevelId - 1].name;
            this.scene.start('finishedlevel', {
                music: this.audio.music,
                stageclear: this.audio.stageclear,
                score: this.score,
                maxScore: this.totalPossiblePointsInLevel,
                fails: this.fails,
                gameTime: this.gameTime,
                nextLevel: function () {
                    this.scene.start(nextSceneKey, {
                        levelId: nextLevelId,
                        totalFails: updatedTotalFails,
                        fails: 0,
                        gameTime: 0,
                    });
                },
            });
        } else {
            this.scene.start('finishedlastlevel', {
                music: this.audio.music,
                stageclear: this.audio.stageclear,
                score: this.score,
                maxScore: this.totalPossiblePointsInLevel,
                fails: this.fails,
                totalFails: updatedTotalFails,
                gameTime: this.gameTime,
                backToMenu: function () {
                    this.scene.start('menu');
                },
            });
        }
    }

    handleExplosionDying() {
        if (this.isExploding || this.isDying) return;

        this.isExploding = true;
        this.isDying = true;
        this.audio.music.stop();
        this.removeMarioColliders();

        const explosionAnim = this.add.sprite(this.mario.x, this.mario.y, 'explosion');
        explosionAnim.anims.play(Config.explosion.frames.framesName);
        this.audio.explosionSound.play();

        this.mario.visible = false;
        this.mario.body.immovable = true;
        this.mario.body.allowGravity = false;
        this.mario.body.velocity.x = 0;
        this.mario.body.velocity.y = 0;

        this.time.delayedCall(1650, () => {
            this.incrementFails();
            this.restartGame();
        }, [], this);
    }

    updateAudioVolumes(volume) {
        this.sliderValue = volume;
        this.registry.set('volume', volume);
        Object.values(this.audio).forEach(sound => sound.setVolume(volume));
    }

    destroyEnemy(fireball, entity) {
        if (!fireball?.active || !entity?.active) return;

        let points = 0;

        if (entity.name === Config.bullet.name || entity.name === Config.bullet.redName) points = Config.bullet.bulletHitPoints;
        else if (entity.name === Config.goomba.name) points = Config.goomba.goombaHitPoints;

        this.updateScoreText(points);
        this.audio.pop.play();
        this.destroyFireball(fireball);
        entity.destroy();
    }

    handleGoombaWallCollision(goomba, wall) {
        if (goomba.body.touching.right || goomba.body.blocked.right) {
            goomba.body.setVelocityX(-Math.abs(Config.goomba.velocityX));
            goomba.setFlipX(!Config.goomba.initialFlip);
        } else if (goomba.body.touching.left || goomba.body.blocked.left) {
            goomba.body.setVelocityX(Math.abs(Config.goomba.velocityX));
            goomba.setFlipX(Config.goomba.initialFlip);
        }
    }

    handleGoombaHit(mario, goomba) {
        if (this.isDying || goomba.hit) return;

        const marioBottom = mario.y + mario.body.height / 2;
        const goombaTop = goomba.y - goomba.body.height / 2;

        if (marioBottom >= goombaTop - Config.goomba.collisionTolerance && marioBottom <= goombaTop + Config.goomba.collisionTolerance) {
            goomba.anims.stop(Config.goomba.frames.framesName);
            goomba.setFrame(Config.goomba.frames.dieFrame);
            goomba.body.setVelocity(0, 0);
            goomba.hit = true;
            goomba.body.checkCollision.none = true;

            this.updateScoreText(Config.goomba.goombaHitPoints);
            mario.body.velocity.y = Config.goomba.playerHitJumpHeight;
            this.audio.pop.play();

            this.time.delayedCall(Config.goomba.despawnTime, () => {
                goomba.destroy();
            }, [], this);
        } else {
            this.playerDie(true);
        }
    }

    jump() {
        if (this.isValidJump()) {
            if (this.counter === 0) this.mario.body.velocity.y = Config.player.jumpHeight;
            else this.mario.body.velocity.y = Config.player.doubleJumpHeight;
            this.incrementJumps();
            this.audio.jumpsound.play();
            this.counter++;
        }
    }

    fly() {
        this.mario.body.velocity.y = Config.player.flySpeedY;
    }

    isValidJump() {
        return this.isOnFloor() || this.counter <= 1;
    }

    isOnFloor() {
        if (this.onFloor() || this.mario.body.touching.down) {
            this.counter = 0;
            return true;
        }
        return false;
    }

    mptouchedown(mplayer, mplatform) {
        if (mplatform.body.touching.up && mplayer.body.touching.down) {
            mplayer.body.blocked.down = false;
        }
    }

    collectCoins(mario, coin) {
        if (this.isDying) return;

        coin.destroy();

        this.updateScoreText(Config.coins.coinPoints);
        this.coinsAmount++;
        this.coinsText.setText(messages.coins_message.replace("{0}", this.coinsAmount).replace("{1}", this.totalPossibleCoinsInLevel));

        this.audio.coinsound.play();
    }

    incrementFails() {
        this.fails += 1;
        this.failsText.setText(messages.failscounter_message + this.fails);
    }

    updateScoreText(points) {
        this.score += points;
        this.scoreText.setText(messages.score_message.replace("{0}", this.score).replace("{1}", this.totalPossiblePointsInLevel));
    }

    incrementJumps() {
        this.jumps += 1;
    }

    onFloor() {
        return this.mario.body.onFloor();
    }

    toggleFullscreenMode() {
        const { scale, device, canvas } = this.sys.game;
        const { fullscreen } = device;

        if (scale.isFullscreen) {
            return scale.stopFullscreen();
        }

        if (device.os.desktop) {
            return scale.startFullscreen();
        }

        if (fullscreen.available && fullscreen.request && typeof canvas[fullscreen.request] === 'function') {
            canvas[fullscreen.request]();
        }
        this.showMobileFullscreenHint();

        if (screen.orientation?.lock) {
            screen.orientation.lock('landscape')
                .then(() => console.log('Screen orientation locked to landscape'))
                .catch((err) => console.log('Orientation lock failed:', err.name));
        }
    }

    showMobileFullscreenHint() {
        const cx = Config.canvas.width / 2;
        const hintY = Config.canvas.height / 1.6;
        const iconY = Config.canvas.height / 2.2;

        const fullscreenHint = this.add.text(cx, hintY, messages.fullscreen_landscape_hit, {
            fontSize: '30px',
            fill: 'red',
            align: 'center',
            stroke: 'darkred',
            strokeThickness: 1.5
        }).setScrollFactor(0).setOrigin(0.5);

        const landscapeIcon = this.add.image(cx, iconY, 'landscape-icon')
            .setScrollFactor(0)
            .setOrigin(0.5);

        this.time.delayedCall(Config.fullscreenHintDisplayDuration, () => {
            fullscreenHint.destroy();
            landscapeIcon.destroy();
        });
    }
}

class Level1 extends BaseLevel {}
class Level2 extends BaseLevel {}

class Level3 extends BaseLevel {
    getBackgroundTextures() {
        return { sky: 'clouds-winter', middle: 'bushes-winter', foreground: 'trees-winter' };
    }
}

class Level4 extends BaseLevel {}
class Level5 extends BaseLevel {}

const levels = [
    { name: 'level1', classRef: Level1 },
    { name: 'level2', classRef: Level2 },
    { name: 'level3', classRef: Level3 },
    { name: 'level4', classRef: Level4 },
    { name: 'level5', classRef: Level5 },
];

const game = new Phaser.Game(Config.canvas);

game.scene.add("finishedlevel", FinishedLevel);
game.scene.add("finishedlastlevel", FinishedLastLevel);
game.scene.add("preload", Preload);
game.scene.add("menu", Menu);

levels.forEach(lvl => {
    game.scene.add(lvl.name, lvl.classRef);
});

game.scene.start("preload");

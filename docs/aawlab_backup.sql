-- MySQL dump 10.13  Distrib 8.0.45, for Win64 (x86_64)
--
-- Host: 127.0.0.1    Database: aawlab
-- ------------------------------------------------------
-- Server version	8.0.45

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Current Database: `aawlab`
--

CREATE DATABASE /*!32312 IF NOT EXISTS*/ `aawlab` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;

USE `aawlab`;

--
-- Table structure for table `admin_sessions`
--

DROP TABLE IF EXISTS `admin_sessions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `admin_sessions` (
  `token` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '会话令牌',
  `user_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '关联 admin_users.id',
  `expires_at` datetime(3) NOT NULL COMMENT '过期时间',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`token`),
  KEY `idx_admin_sessions_user` (`user_id`),
  KEY `idx_admin_sessions_exp` (`expires_at`),
  CONSTRAINT `fk_admin_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `admin_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='管理后台登录会话表';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `admin_sessions`
--

LOCK TABLES `admin_sessions` WRITE;
/*!40000 ALTER TABLE `admin_sessions` DISABLE KEYS */;
/*!40000 ALTER TABLE `admin_sessions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `admin_users`
--

DROP TABLE IF EXISTS `admin_users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `admin_users` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '账号ID，如 usr_admin',
  `username` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '登录用户名',
  `display_name` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '显示名称',
  `role` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'viewer' COMMENT '角色: admin / therapist / viewer',
  `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '密码哈希 (scrypt/bcrypt)',
  `enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否启用: 1启用 0禁用',
  `last_login_at` datetime(3) DEFAULT NULL COMMENT '最近登录时间',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_users_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='管理后台账号表';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `admin_users`
--

LOCK TABLES `admin_users` WRITE;
/*!40000 ALTER TABLE `admin_users` DISABLE KEYS */;
INSERT INTO `admin_users` VALUES ('adm_default_admin','admin','系统管理员','admin','377ac2d8eeaef06a16143a38a6af8dc1:7e52c486cc841c1a201d71d083159c2917aa4bd37f9ba768ee0034202858977a',1,'2026-12-15 21:10:30.954','2026-12-16 05:05:32.913','2026-12-20 17:44:03.027');
/*!40000 ALTER TABLE `admin_users` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ankle_checkins`
--

DROP TABLE IF EXISTS `ankle_checkins`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ankle_checkins` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `patient_id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '用户ID',
  `checkin_date` date NOT NULL COMMENT '打卡日期 (UTC+8)',
  `slot_key` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '时段: morning(9点) / noon(13点) / afternoon(17点) / evening(21点)',
  `foot` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'left' COMMENT 'left / right',
  `posture` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'lying',
  `mode` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'keep' COMMENT 'keep / beat',
  `sets_completed` int NOT NULL DEFAULT '0' COMMENT '已完成次数',
  `qualified_reps` int NOT NULL DEFAULT '0' COMMENT '合格次数',
  `target_sets` int NOT NULL DEFAULT '20' COMMENT '时段目标次数',
  `avg_rms_mv` decimal(8,2) NOT NULL DEFAULT '0.00',
  `baseline_mv` decimal(8,2) NOT NULL DEFAULT '0.00',
  `range_min_mv` decimal(8,2) NOT NULL DEFAULT '0.00',
  `range_max_mv` decimal(8,2) NOT NULL DEFAULT '0.00',
  `compliance_rate` decimal(5,2) NOT NULL DEFAULT '0.00',
  `status` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'none' COMMENT 'none / partial / done',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ankle_checkin` (`patient_id`,`checkin_date`,`slot_key`),
  KEY `idx_ankle_checkin_date` (`checkin_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='单脚踝泵 4 时段打卡执行表';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ankle_checkins`
--

LOCK TABLES `ankle_checkins` WRITE;
/*!40000 ALTER TABLE `ankle_checkins` DISABLE KEYS */;
/*!40000 ALTER TABLE `ankle_checkins` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ankle_user_settings`
--

DROP TABLE IF EXISTS `ankle_user_settings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ankle_user_settings` (
  `patient_id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '用户ID',
  `foot` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'left' COMMENT '默认训练脚: left / right',
  `posture` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'lying' COMMENT '默认姿态: lying / standing',
  `hold_sec` int NOT NULL DEFAULT '4' COMMENT '保持秒数 (3-5)',
  `personal_base_mv` decimal(8,2) DEFAULT NULL COMMENT '前 5 次自动校准基准值 (mV)',
  `range_min_mv` decimal(8,2) DEFAULT NULL COMMENT '计算后个人合格下限 (mV)',
  `range_max_mv` decimal(8,2) DEFAULT NULL COMMENT '计算后个人合格上限 (mV)',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`patient_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户踝泵偏好与校准基准表';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ankle_user_settings`
--

LOCK TABLES `ankle_user_settings` WRITE;
/*!40000 ALTER TABLE `ankle_user_settings` DISABLE KEYS */;
/*!40000 ALTER TABLE `ankle_user_settings` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `battle_rooms`
--

DROP TABLE IF EXISTS `battle_rooms`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `battle_rooms` (
  `room_code` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '房间号',
  `game_mode` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'cruise',
  `status` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'waiting' COMMENT 'waiting / playing / finished',
  `host_id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '房主 user/patient id',
  `guest_id` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '访客 user/patient id',
  `state_json` json DEFAULT NULL COMMENT '双方实时分数与状态快照 JSON',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`room_code`),
  KEY `idx_battle_status` (`status`,`created_at` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='联机对战房间表';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `battle_rooms`
--

LOCK TABLES `battle_rooms` WRITE;
/*!40000 ALTER TABLE `battle_rooms` DISABLE KEYS */;
/*!40000 ALTER TABLE `battle_rooms` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `compliance_summary`
--

DROP TABLE IF EXISTS `compliance_summary`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `compliance_summary` (
  `patient_id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '用户ID 或 all',
  `total_sessions` int NOT NULL DEFAULT '0',
  `avg_compliance` decimal(5,2) NOT NULL DEFAULT '0.00',
  `total_duration_sec` int NOT NULL DEFAULT '0',
  `total_alerts` int NOT NULL DEFAULT '0',
  `max_rms_mv` decimal(8,2) NOT NULL DEFAULT '0.00',
  `rows_json` json DEFAULT NULL COMMENT '按游戏模式维度统计明细 JSON',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`patient_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='达标汇总统计缓存表';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `compliance_summary`
--

LOCK TABLES `compliance_summary` WRITE;
/*!40000 ALTER TABLE `compliance_summary` DISABLE KEYS */;
INSERT INTO `compliance_summary` VALUES ('all',4,87.00,238,1,284.20,'[{\"gameMode\": \"dino\", \"gameName\": \"快跑小恐龙\", \"maxRmsMv\": 125.6, \"sessions\": 2, \"alertCount\": 0, \"avgCompliance\": 85, \"totalDurationSec\": 28}, {\"gameMode\": \"cruise\", \"gameName\": \"晴空热气球\", \"maxRmsMv\": 284.2, \"sessions\": 2, \"alertCount\": 1, \"avgCompliance\": 89, \"totalDurationSec\": 210}]','2026-12-20 16:58:50.294'),('P004',2,85.00,28,0,125.60,'[{\"gameMode\": \"dino\", \"gameName\": \"快跑小恐龙\", \"maxRmsMv\": 125.6, \"sessions\": 2, \"alertCount\": 0, \"avgCompliance\": 85, \"totalDurationSec\": 28}]','2026-12-20 16:58:50.294');
/*!40000 ALTER TABLE `compliance_summary` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `dictionaries`
--

DROP TABLE IF EXISTS `dictionaries`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `dictionaries` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `category` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '分类: muscle / stage',
  `label` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '字典项名称',
  `sort_order` int NOT NULL DEFAULT '0' COMMENT '排序',
  `enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否启用',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_dict_cat_label` (`category`,`label`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='基础字典表';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `dictionaries`
--

LOCK TABLES `dictionaries` WRITE;
/*!40000 ALTER TABLE `dictionaries` DISABLE KEYS */;
INSERT INTO `dictionaries` VALUES (1,'muscle','小腿三头肌 (腓肠肌/比目鱼肌)',1,1,'2026-12-20 16:11:12.830'),(2,'muscle','胫骨前肌',2,1,'2026-12-20 16:11:12.830'),(3,'muscle','股四头肌 (VMO)',3,1,'2026-12-20 16:11:12.830'),(4,'muscle','前臂屈腕肌群',4,1,'2026-12-20 16:11:12.830'),(5,'stage','入门热身',1,1,'2026-12-20 16:11:12.830'),(6,'stage','标准训练',2,1,'2026-12-20 16:11:12.830'),(7,'stage','进阶耐力',3,1,'2026-12-20 16:11:12.830');
/*!40000 ALTER TABLE `dictionaries` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `patients`
--

DROP TABLE IF EXISTS `patients`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `patients` (
  `id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '用户专属编号，如 P001',
  `name` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '姓名或昵称',
  `ward` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '病房 / 护理单元',
  `nick_name` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '微信昵称',
  `avatar_url` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '头像地址',
  `wx_open_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '微信小程序 openid (唯一)',
  `wx_code` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '最近一次微信登录凭证摘要',
  `muscle` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '小腿三头肌' COMMENT '目标训练肌群',
  `stage` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '阶段标签',
  `preset_id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'mid_endurance' COMMENT '关联阈值方案ID',
  `last_login_at` datetime(3) DEFAULT NULL COMMENT '最近登录时间',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_patients_wx_open_id` (`wx_open_id`),
  KEY `idx_patients_ward` (`ward`),
  KEY `idx_patients_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='训练用户档案表';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `patients`
--

LOCK TABLES `patients` WRITE;
/*!40000 ALTER TABLE `patients` DISABLE KEYS */;
INSERT INTO `patients` VALUES ('P001','林女士','','','',NULL,'','右腿股四头肌 (VMO)','膝关节 ACL 术后第 4 周','mid_endurance',NULL,'2026-12-11 00:30:10.899','2026-12-20 16:58:50.289'),('P002','陈先生','','','',NULL,'','右前臂屈腕肌群','腕部肌腱修复术后第 2 周','early_wakeup',NULL,'2026-12-14 00:30:10.899','2026-12-20 16:58:50.290');
/*!40000 ALTER TABLE `patients` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `safety_alerts`
--

DROP TABLE IF EXISTS `safety_alerts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `safety_alerts` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '告警ID',
  `patient_id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '用户ID',
  `patient_name` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '用户名称快照',
  `device_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '设备ID',
  `device_name` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '设备名称',
  `level` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'danger' COMMENT '等级: warn / danger',
  `rms_mv` decimal(8,2) NOT NULL DEFAULT '0.00' COMMENT '触发时 RMS (mV)',
  `peak_mv` decimal(8,2) NOT NULL DEFAULT '0.00' COMMENT '峰值 RMS (mV)',
  `threshold_mv` decimal(8,2) NOT NULL DEFAULT '0.00' COMMENT '当时安全红线阈值 (mV)',
  `sustain_ms` int NOT NULL DEFAULT '0',
  `source` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ble',
  `acknowledged` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否已核查确认',
  `note` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '核查备注',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `ack_at` datetime(3) DEFAULT NULL COMMENT '核查时间',
  PRIMARY KEY (`id`),
  KEY `idx_alerts_patient_created` (`patient_id`,`created_at` DESC),
  KEY `idx_alerts_ack` (`acknowledged`,`created_at` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='安全红线告警记录表';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `safety_alerts`
--

LOCK TABLES `safety_alerts` WRITE;
/*!40000 ALTER TABLE `safety_alerts` DISABLE KEYS */;
INSERT INTO `safety_alerts` VALUES ('alt_demo_1','P001','林女士','AAW-CORE-01','AAWLab sEMG','danger',284.20,284.20,260.00,420,'ble',0,'','2026-12-16 00:00:10.899',NULL);
/*!40000 ALTER TABLE `safety_alerts` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `threshold_configs`
--

DROP TABLE IF EXISTS `threshold_configs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `threshold_configs` (
  `patient_id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '用户ID，全局默认值为 default',
  `device_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'default' COMMENT '绑定设备ID',
  `preset_id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'mid_endurance' COMMENT '预设方案ID',
  `label` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '全局默认方案' COMMENT '方案显示名称',
  `unit` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'mV' COMMENT '肌电单位',
  `recommended_game` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'cruise' COMMENT '推荐模式',
  `target_min_mv` decimal(8,2) NOT NULL DEFAULT '70.00' COMMENT '目标发力下限 (mV)',
  `release_threshold_mv` decimal(8,2) NOT NULL DEFAULT '45.00' COMMENT '放松回落阈值 (mV)',
  `warning_threshold_mv` decimal(8,2) NOT NULL DEFAULT '180.00' COMMENT '边缘预警阈值 (mV)',
  `danger_threshold_mv` decimal(8,2) NOT NULL DEFAULT '260.00' COMMENT '安全红线上限 (mV)',
  `max_display_mv` decimal(8,2) NOT NULL DEFAULT '350.00' COMMENT '量程显示上限 (mV)',
  `lower_bound_pct` decimal(5,2) NOT NULL DEFAULT '70.00' COMMENT '个人基准合格下限 (%)',
  `upper_bound_pct` decimal(5,2) NOT NULL DEFAULT '130.00' COMMENT '个人基准合格上限 (%)',
  `calibration_reps` int NOT NULL DEFAULT '5' COMMENT '赛前自动校准次数',
  `target_reps` int NOT NULL DEFAULT '20' COMMENT '单组默认目标次数',
  `hold_sec` int NOT NULL DEFAULT '4' COMMENT '单次踩油门保持秒数',
  `min_in_range_ratio` int NOT NULL DEFAULT '60',
  `relax_bound_pct` int NOT NULL DEFAULT '30',
  `ramp_grace_ms` int NOT NULL DEFAULT '500',
  `inactive_warn_days` int NOT NULL DEFAULT '2',
  `work_sec` int NOT NULL DEFAULT '5' COMMENT '发力阶段时长(s)',
  `rest_sec` int NOT NULL DEFAULT '5' COMMENT '放松阶段时长(s)',
  `session_goal_sec` int NOT NULL DEFAULT '120' COMMENT '单次训练目标时长(s)',
  `sustain_duration_ms` int NOT NULL DEFAULT '300' COMMENT '告警持续判定窗口(ms)',
  `cooldown_ms` int NOT NULL DEFAULT '2500' COMMENT '告警冷却时长(ms)',
  `auto_pause_on_danger` tinyint(1) NOT NULL DEFAULT '0' COMMENT '越线自动暂停',
  `alert_audio` tinyint(1) NOT NULL DEFAULT '1' COMMENT '语音/声音警示',
  `alert_vibrate` tinyint(1) NOT NULL DEFAULT '1' COMMENT '震动警示',
  `notch_50hz` tinyint(1) NOT NULL DEFAULT '1' COMMENT '50Hz 工频陷波',
  `block_while_charging` tinyint(1) NOT NULL DEFAULT '0' COMMENT '充电时禁止训练',
  `redline_enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否启用安全红线守护',
  `difficulty_ramp_enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否启用动态难度递增',
  `difficulty_max_scale` decimal(4,2) NOT NULL DEFAULT '1.60' COMMENT '最大难度倍率',
  `difficulty_ramp_sec` int NOT NULL DEFAULT '90' COMMENT '难度递增周期(s)',
  `battle_enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT '是否启用联机对战',
  `enabled_games_json` json DEFAULT NULL COMMENT '模块启用开关 JSON',
  `game_params_json` json DEFAULT NULL COMMENT '扩展参数 JSON',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`patient_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='肌电安全阈值与百分比区间配置表';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `threshold_configs`
--

LOCK TABLES `threshold_configs` WRITE;
/*!40000 ALTER TABLE `threshold_configs` DISABLE KEYS */;
INSERT INTO `threshold_configs` VALUES ('default','default','mid_endurance','标准足踝训练 20 次统一方案','mV','cruise',70.00,45.00,180.00,260.00,350.00,70.00,130.00,3,20,5,60,30,500,2,5,4,120,300,2500,0,1,1,1,0,1,1,1.60,90,1,'{\"dino\": true, \"slice\": true, \"cruise\": true, \"raiden\": true, \"inflate\": true}','{\"perGame\": {\"dino\": {\"enabled\": true, \"rampSec\": 90, \"birdRate\": 34, \"maxScale\": 1.6, \"rampEnabled\": true, \"hazardDamage\": true, \"initialLives\": 5, \"baseSpeedScale\": 1, \"showGuideOnStart\": true}, \"slice\": {\"enabled\": true, \"rampSec\": 90, \"bombRate\": 16, \"maxScale\": 1.6, \"bombEnabled\": true, \"rampEnabled\": true, \"initialLives\": 5, \"baseSpeedScale\": 1, \"showGuideOnStart\": true}, \"cruise\": {\"enabled\": true, \"rampSec\": 90, \"birdRate\": 34, \"maxScale\": 1.6, \"rampEnabled\": true, \"initialLives\": 5, \"boostRingRate\": 28, \"baseSpeedScale\": 1, \"showGuideOnStart\": true}, \"raiden\": {\"enabled\": true, \"rampSec\": 90, \"maxScale\": 1.6, \"eliteRate\": 35, \"rampEnabled\": true, \"initialLives\": 5, \"baseSpeedScale\": 1, \"bossIntervalSec\": 18, \"showGuideOnStart\": true}, \"inflate\": {\"enabled\": true, \"lockSec\": 0.9, \"rampSec\": 90, \"maxScale\": 1.6, \"chestRate\": 35, \"rampEnabled\": true, \"initialLives\": 5, \"baseSpeedScale\": 1, \"showGuideOnStart\": true}}, \"gameParams\": {\"bombEnabled\": true, \"initialLives\": 5, \"raidenBossSec\": 18, \"sliceBombRate\": 16, \"baseSpeedScale\": 1, \"showGuideOnStart\": true}}','2026-12-20 17:44:03.031'),('P001','default','mid_endurance','林女士 · ACL 术后中期方案','mV','cruise',30.00,18.00,180.00,260.00,350.00,70.00,130.00,5,20,4,60,30,500,2,5,5,120,300,2500,0,1,1,1,0,1,1,1.60,90,1,'{\"dino\": true, \"slice\": true, \"cruise\": true, \"raiden\": true, \"inflate\": true}','{\"gameParams\": {\"bombEnabled\": true, \"initialLives\": 5, \"raidenBossSec\": 18, \"sliceBombRate\": 16, \"baseSpeedScale\": 1, \"showGuideOnStart\": true}}','2026-12-20 16:58:50.291'),('P002','default','mid_endurance','陈先生 · 术后早期唤醒方案','mV','cruise',20.00,12.00,140.00,190.00,260.00,70.00,130.00,5,20,4,60,30,500,2,3,5,90,250,2500,1,1,1,1,0,1,0,1.20,120,0,'{\"dino\": true, \"slice\": true, \"cruise\": true, \"raiden\": true, \"inflate\": true}','{\"gameParams\": {\"bombEnabled\": true, \"initialLives\": 5, \"raidenBossSec\": 18, \"sliceBombRate\": 16, \"baseSpeedScale\": 1, \"showGuideOnStart\": true}}','2026-12-20 16:58:50.291');
/*!40000 ALTER TABLE `threshold_configs` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `training_sessions`
--

DROP TABLE IF EXISTS `training_sessions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `training_sessions` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '训练记录ID',
  `patient_id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '用户ID',
  `patient_name` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '用户名称快照',
  `ward` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '病房/护理单元快照',
  `device_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '设备ID',
  `game_mode` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '模式: ankle_keep / ankle_beat / cruise / dino / raiden / inflate / slice',
  `game_title` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `foot` varchar(16) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '左右脚: left / right',
  `posture` varchar(16) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '姿态: lying / standing',
  `score` int NOT NULL DEFAULT '0' COMMENT '得分',
  `qualified_reps` int NOT NULL DEFAULT '0' COMMENT '合格次数',
  `completed_reps` int NOT NULL DEFAULT '0',
  `under_reps` int NOT NULL DEFAULT '0',
  `over_reps` int NOT NULL DEFAULT '0',
  `relax_fail_reps` int NOT NULL DEFAULT '0',
  `target_reps` int NOT NULL DEFAULT '0' COMMENT '目标总次数',
  `compliance_rate` decimal(5,2) NOT NULL DEFAULT '0.00' COMMENT '合格率/达标率 (%)',
  `duration_sec` int NOT NULL DEFAULT '0' COMMENT '训练时长(s)',
  `max_rms_mv` decimal(8,2) NOT NULL DEFAULT '0.00' COMMENT '峰值 RMS (mV)',
  `avg_rms_mv` decimal(8,2) NOT NULL DEFAULT '0.00',
  `baseline_mv` decimal(8,2) NOT NULL DEFAULT '0.00',
  `range_min_mv` decimal(8,2) DEFAULT NULL,
  `range_max_mv` decimal(8,2) DEFAULT NULL,
  `alert_count` int NOT NULL DEFAULT '0' COMMENT '红线告警次数',
  `source` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ble',
  `envelope_curve` json DEFAULT NULL COMMENT '清洗后肌电包络采样曲线 JSON',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_sessions_patient_created` (`patient_id`,`created_at` DESC),
  KEY `idx_sessions_mode_created` (`game_mode`,`created_at` DESC),
  KEY `idx_sessions_created` (`created_at` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='训练记录明细表';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `training_sessions`
--

LOCK TABLES `training_sessions` WRITE;
/*!40000 ALTER TABLE `training_sessions` DISABLE KEYS */;
INSERT INTO `training_sessions` VALUES ('ses_1797381608941_cng2','P004','未绑定患者','','SIM-AAW-CORE-01','dino','',NULL,NULL,605,0,0,0,0,0,0,85.00,14,120.40,52.40,0.00,NULL,NULL,0,'simulator','[17.7, 113.5, 18.7, 116.7, 20.1, 114.5, 18.6, 101.2, 17.7, 86.9]','2026-12-16 00:40:08.941'),('ses_1797383944064_4qoi','P004','未绑定患者','','SIM-AAW-CORE-01','dino','',NULL,NULL,595,0,0,0,0,0,0,85.00,14,125.60,51.80,0.00,NULL,NULL,0,'simulator','[68.8, 16.7, 31.8, 36, 20.2, 65.1, 18.3, 108.8, 19.3, 113.1]','2026-12-16 01:19:04.064'),('ses_demo_1','P001','林女士','','AAW-CORE-01','cruise','',NULL,NULL,420,0,0,0,0,0,0,86.00,120,284.20,118.40,18.50,NULL,NULL,1,'ble','[117, 145, 147, 122, 92, 32, 22, 27, 32, 22, 117, 145, 147, 122, 92, 22, 27, 32, 22, 27, 117, 145, 147, 284, 92, 27, 32, 22, 27, 32, 117, 145, 147, 122, 92, 32, 22, 27, 32, 22, 117, 145, 147, 122, 92, 22, 27, 32]','2026-12-16 00:05:10.899'),('ses_demo_2','P002','陈先生','','AAW-CORE-02','cruise','',NULL,NULL,360,0,0,0,0,0,0,92.00,90,132.00,74.60,14.20,NULL,NULL,0,'ble','[82, 101, 103, 85, 64, 32, 22, 27, 32, 22, 82, 101, 103, 85, 64, 22, 27, 32, 22, 27, 82, 101, 103, 85, 64, 27, 32, 22, 27, 32, 82, 101, 103, 85, 64, 32, 22, 27, 32, 22, 82, 101, 103, 85, 64, 22, 27, 32]','2026-12-15 23:00:10.899');
/*!40000 ALTER TABLE `training_sessions` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-20 21:33:17

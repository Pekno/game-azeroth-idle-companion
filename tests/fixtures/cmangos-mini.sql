-- A tiny world database in the CMaNGOS layout, with invented content, for the importer's tests.
-- Zone 9001 (levels 5-10) around (0..100, 0..100) on map 0, zone 9002 (levels 10-15) around (1000, 1000).
-- Instance 9100: one door, three clusters of elites, two bosses spawned once (and a scripted one the config pins).
-- Instance 9200: two doors far apart, an elite pair and a boss behind each (the second one rank 3).
-- Every creature has its life (MinLevelHealth, MaxLevelHealth); every zone monster its coins and a loot table, the rare
-- its respawn timer; every boss and pack its table: what the game's content rules want of a world.
/*!40101 SET NAMES utf8 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;

DROP TABLE IF EXISTS `creature_equip_template`;
CREATE TABLE `creature_equip_template` (
  `entry` int unsigned NOT NULL DEFAULT '0',
  `equipentry1` int unsigned NOT NULL DEFAULT '0',
  `equipentry2` int unsigned NOT NULL DEFAULT '0',
  `equipentry3` int unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`entry`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8;

LOCK TABLES `creature_equip_template` WRITE;
INSERT INTO `creature_equip_template` VALUES
(1,2092,0,0);
UNLOCK TABLES;

DROP TABLE IF EXISTS `creature_template`;
CREATE TABLE `creature_template` (
  `Entry` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `Name` char(100) NOT NULL DEFAULT '',
  `MinLevel` tinyint(3) unsigned NOT NULL DEFAULT '1',
  `MaxLevel` tinyint(3) unsigned NOT NULL DEFAULT '1',
  `Faction` smallint(5) unsigned NOT NULL DEFAULT '0',
  `NpcFlags` int(10) unsigned NOT NULL DEFAULT '0',
  `UnitFlags` int(10) unsigned NOT NULL DEFAULT '0',
  `CreatureType` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `Rank` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `MinLootGold` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `MaxLootGold` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `LootId` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `ExtraFlags` int(10) unsigned NOT NULL DEFAULT '0',
  `Family` tinyint NOT NULL DEFAULT '0',
  `MinLevelHealth` int(10) unsigned NOT NULL DEFAULT '0',
  `MaxLevelHealth` int(10) unsigned NOT NULL DEFAULT '0',
  `ModelId1` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `ModelId2` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `ModelId3` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `ModelId4` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `SkinningLootId` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `GossipMenuId` mediumint(8) unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`Entry`),
  KEY `idx_name` (`Name`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8 COMMENT='Creature System';

LOCK TABLES `creature_template` WRITE;
INSERT INTO `creature_template` VALUES
(101,'Loup d\'essai',5,7,14,0,0,1,0,0,0,101,0,0,102,137,1101,0,0,0,9600,0),
(102,'Bandit ''Sans-Nom''',8,10,14,0,0,7,0,5,15,102,0,0,156,198,1102,0,0,0,0,0),
(103,'Ours rare',9,9,14,0,0,1,4,0,0,101,0,4,380,380,1103,0,0,0,0,0),
(104,'Chef élite',10,10,14,0,0,7,1,20,40,102,0,0,594,594,1104,0,0,0,0,0),
(105,'Marchand; ambulant',8,8,35,128,0,7,0,0,0,0,0,0,156,156,1105,0,0,0,0,0),
(106,'Lapin',1,1,31,0,0,8,0,0,0,0,0,0,8,8,1106,0,0,0,0,0),
(107,'Loup des collines',11,13,14,0,0,1,0,0,0,101,0,1,222,276,1107,0,0,0,0,0),
(108,'Bandit A',8,9,14,0,0,7,0,1,3,102,0,0,156,176,1108,0,0,0,0,0),
(109,'Bandit B',8,9,14,0,0,7,0,1,3,102,0,0,156,176,1109,0,0,0,0,0),
(110,'Aubergiste d\'essai',30,30,35,132,0,7,0,0,0,0,0,0,1342,1342,1110,0,0,0,0,110),
(201,'Gardien d\'essai',20,22,14,0,0,7,1,10,20,201,0,0,1300,1450,1201,0,0,0,0,0),
(202,'Sentinelle de pierre',21,22,14,0,0,6,1,10,20,202,0,0,1380,1450,1202,0,0,0,0,0),
(203,'Chef de la caverne',24,24,14,0,0,7,1,30,50,203,0,0,3200,3200,1203,0,0,0,0,0),
(204,'Seigneur des essais',25,25,14,0,0,6,1,30,50,204,0,0,3400,3400,1204,0,0,0,0,0),
(205,'Rat d\'essai',15,15,14,0,0,1,1,1,2,0,0,0,900,900,0,1205,0,0,0,0),
(206,'Esprit invoqué',25,25,14,0,0,6,1,0,0,206,0,0,3400,3400,1206,0,0,0,0,0),
(210,'Garde de l\'aile',30,31,14,0,0,7,1,5,10,201,0,0,3300,3450,1210,0,0,0,0,0),
(211,'Maître de l\'aile',32,32,14,0,0,7,1,5,10,203,0,0,5400,5400,1211,0,0,0,0,0),
(212,'Ancien de l\'aile',33,33,14,0,0,6,3,5,10,204,0,0,9800,9800,1212,0,0,0,0,0),
(541,'Riding Gryphon',1,1,35,0,0,8,0,0,0,0,0,0,8,8,6852,0,0,0,0,0),
(2224,'Wind Rider',1,1,35,0,0,8,0,0,0,0,0,0,8,8,0,6851,0,0,0,0),
(3574,'Riding Bat',1,1,35,0,0,8,0,0,0,0,0,0,8,8,1566,0,0,0,0,0);
UNLOCK TABLES;

CREATE TABLE `creature` (
  `guid` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `id` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `map` smallint(5) unsigned NOT NULL DEFAULT '0',
  `position_x` float NOT NULL DEFAULT '0',
  `position_y` float NOT NULL DEFAULT '0',
  `position_z` float NOT NULL DEFAULT '0',
  `orientation` float NOT NULL DEFAULT '0',
  `spawntimesecsmin` int(10) unsigned NOT NULL DEFAULT '120',
  `spawntimesecsmax` int(10) unsigned NOT NULL DEFAULT '120',
  PRIMARY KEY (`guid`)
);
INSERT INTO `creature` VALUES (1,101,0,10,10,0,0,300,300),(2,101,0,20,10,0,0,300,300),(3,101,0,30,10,0,0,240,360),(4,101,0,40,10,0,0,600,600),
(5,102,0,10,50,0,0,300,300),(6,102,0,20,50,0,0,300,300),(7,103,0,50,50,0,0,7200,10800),(8,104,0,60,60,0,0,300,300),
(9,105,0,5,5,0,0,300,300),(10,106,0,15,15,0,0,60,60),(11,0,0,25,60,0,0,300,300),(12,101,0,70,70,0,0,300,300),(13,101,0,80,70,0,0,300,300),
(14,101,0,90,90,0,0,300,300),(15,102,0,12,52,0,0,300,300),(16,102,0,14,52,0,0,300,300),
(20,107,0,1000,1000,0,0,300,300),(21,107,0,1010,1000,0,0,300,300),(22,107,0,1020,1000,0,0,300,300),(30,101,1,10,10,0,0,300,300),
(100,201,9100,30,0,0,0,7200,7200),(101,201,9100,35,5,0,0,7200,7200),(102,201,9100,32,-6,0,0,7200,7200),(103,205,9100,32,1,0,0,7200,7200),
(104,202,9100,120,10,0,0,7200,7200),(105,202,9100,125,14,0,0,7200,7200),(106,202,9100,118,4,0,0,7200,7200),
(107,201,9100,200,-20,0,0,7200,7200),(108,201,9100,205,-15,0,0,7200,7200),(109,202,9100,198,-12,0,0,7200,7200),
(110,203,9100,150,40,0,0,7200,7200),(111,204,9100,260,0,0,0,7200,7200),
(120,210,9200,20,0,0,0,7200,7200),(121,210,9200,25,4,0,0,7200,7200),(122,211,9200,60,0,0,0,7200,7200),
(123,210,9200,980,0,0,0,7200,7200),(124,210,9200,975,5,0,0,7200,7200),(125,212,9200,940,0,0,0,7200,7200);

CREATE TABLE `creature_spawn_entry` (`guid` int unsigned NOT NULL, `entry` mediumint unsigned NOT NULL, PRIMARY KEY (`guid`,`entry`));
INSERT INTO `creature_spawn_entry` VALUES (11,108),(11,109);

CREATE TABLE `creature_zone` (`Guid` int unsigned NOT NULL, `ZoneId` mediumint unsigned NOT NULL DEFAULT '0', `AreaId` mediumint unsigned NOT NULL DEFAULT '0', PRIMARY KEY (`Guid`));

CREATE TABLE `game_event_creature` (`guid` int(10) unsigned NOT NULL, `event` smallint(6) NOT NULL DEFAULT '0', PRIMARY KEY (`guid`));
INSERT INTO `game_event_creature` VALUES (14,5);

CREATE TABLE `pool_template` (`entry` mediumint(8) unsigned NOT NULL DEFAULT '0', `max_limit` int(10) unsigned NOT NULL DEFAULT '0', `description` varchar(255) DEFAULT NULL, PRIMARY KEY (`entry`));
INSERT INTO `pool_template` VALUES (50,1,'Two dens, one wolf at a time'),(51,1,'Two bushes, one at a time');
CREATE TABLE `pool_creature` (`guid` int(10) unsigned NOT NULL DEFAULT '0', `pool_entry` mediumint(8) unsigned NOT NULL DEFAULT '0', `chance` float unsigned NOT NULL DEFAULT '0', `description` varchar(255) NOT NULL, PRIMARY KEY (`guid`));
INSERT INTO `pool_creature` VALUES (12,50,0,'den one'),(13,50,0,'den two');

CREATE TABLE `spawn_group` (`Id` int NOT NULL, `Name` varchar(200) NOT NULL, `Type` int NOT NULL, `MaxCount` int NOT NULL DEFAULT '0', PRIMARY KEY (`Id`));
INSERT INTO `spawn_group` VALUES (1,'Bandit camp: one of two',0,1);
CREATE TABLE `spawn_group_spawn` (`Id` int NOT NULL, `Guid` int NOT NULL, `SlotId` tinyint NOT NULL DEFAULT '-1', `Chance` int unsigned NOT NULL DEFAULT '0', PRIMARY KEY (`Id`,`Guid`));
INSERT INTO `spawn_group_spawn` VALUES (1,15,-1,0),(1,16,-1,0);

CREATE TABLE `quest_template` (
  `entry` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `ZoneOrSort` smallint(6) NOT NULL DEFAULT '0',
  `QuestLevel` tinyint(3) NOT NULL DEFAULT '0',
  `RequiredClasses` smallint(5) unsigned NOT NULL DEFAULT '0',
  `RequiredSkill` smallint(5) unsigned NOT NULL DEFAULT '0',
  `Title` text,
  `ReqCreatureOrGOId1` mediumint(9) NOT NULL DEFAULT '0',
  `ReqCreatureOrGOId2` mediumint(9) NOT NULL DEFAULT '0',
  `RewRepFaction1` smallint(5) unsigned NOT NULL DEFAULT '0',
  `RewRepValue1` mediumint(9) NOT NULL DEFAULT '0',
  `RewRepFaction2` smallint(5) unsigned NOT NULL DEFAULT '0',
  `RewRepValue2` mediumint(9) NOT NULL DEFAULT '0',
  `Details` text,
  `Objectives` text,
  `OfferRewardText` text,
  `RewChoiceItemId1` mediumint unsigned NOT NULL DEFAULT '0',
  `RewChoiceItemId2` mediumint unsigned NOT NULL DEFAULT '0',
  `RewChoiceItemId3` mediumint unsigned NOT NULL DEFAULT '0',
  `RewChoiceItemId4` mediumint unsigned NOT NULL DEFAULT '0',
  `RewChoiceItemId5` mediumint unsigned NOT NULL DEFAULT '0',
  `RewChoiceItemId6` mediumint unsigned NOT NULL DEFAULT '0',
  `RewChoiceItemCount1` smallint unsigned NOT NULL DEFAULT '0',
  `RewChoiceItemCount2` smallint unsigned NOT NULL DEFAULT '0',
  `RewChoiceItemCount3` smallint unsigned NOT NULL DEFAULT '0',
  `RewChoiceItemCount4` smallint unsigned NOT NULL DEFAULT '0',
  `RewChoiceItemCount5` smallint unsigned NOT NULL DEFAULT '0',
  `RewChoiceItemCount6` smallint unsigned NOT NULL DEFAULT '0',
  `RewItemId1` mediumint unsigned NOT NULL DEFAULT '0',
  `RewItemId2` mediumint unsigned NOT NULL DEFAULT '0',
  `RewItemId3` mediumint unsigned NOT NULL DEFAULT '0',
  `RewItemId4` mediumint unsigned NOT NULL DEFAULT '0',
  `RewItemCount1` smallint unsigned NOT NULL DEFAULT '0',
  `RewItemCount2` smallint unsigned NOT NULL DEFAULT '0',
  `RewItemCount3` smallint unsigned NOT NULL DEFAULT '0',
  `RewItemCount4` smallint unsigned NOT NULL DEFAULT '0',
  `MinLevel` tinyint unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`entry`)
);
-- Rewards: 500 gives the gloves, with its texts (a CRLF, spaces around) and its giver; 501 a choice of the gloves and the
-- dagger (the jerky offered beside them is left out), from a wanted poster; 502 five jerkies and a potion (left out); 504 nothing.
-- 505 is a subzone's (9011, a starting valley the test config maps to 9001): it joins 9001, first by level. 506 and the class
-- quest 507 belong to 9099, no zone of the config: 506 is reported, 507 isn't counted.
INSERT INTO `quest_template` VALUES
(501,9001,9,0,0,'Bandits',102,0,700,75,0,0,'','','',2016,2017,3007,0,0,0,1,1,5,0,0,0,0,0,0,0,0,0,0,0,0),
(500,9001,6,0,0,'Les loups d\'essai',101,0,700,250,701,25,'Salut, $N. Des loups rôdent autour du bourg.\r\n$B$BUn $Gguerrier:guerrière; comme toi saura les chasser.','Tuez 4 Loups d\'essai.','  Merci, $N ! Prends ces gants.  ',0,0,0,0,0,0,0,0,0,0,0,0,2016,0,0,0,1,0,0,0,0),
(502,9002,12,0,0,'Collines',107,0,701,150,0,0,'Les collines sont dangereuses.','','',0,0,0,0,0,0,0,0,0,0,0,0,3007,3008,0,0,5,2,0,0,0),
(503,9001,7,1,0,'Quête de classe',101,0,700,500,0,0,'','','',0,0,0,0,0,0,0,0,0,0,0,0,2017,0,0,0,1,0,0,0,0),
(504,9001,8,0,0,'Sans faction',0,0,0,0,0,0,'','','',0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,9),
(505,9011,2,0,0,'Le vallon d\'essai',0,0,0,0,0,0,'Bienvenue au vallon, $N.','','',0,0,0,0,0,0,0,0,0,0,0,0,2017,0,0,0,1,0,0,0,0),
(506,9099,20,0,0,'Ailleurs',0,0,0,0,0,0,'','','',0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0),
(507,9099,20,8,0,'Ailleurs, pour les mages',0,0,0,0,0,0,'','','',0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0);

-- Who gives the quests: the innkeeper gives 500 (99 has no template: no name, passed over), a wanted poster 501, and
-- orders (item 3009, its startquest) 504.
CREATE TABLE `creature_questrelation` (`id` mediumint unsigned NOT NULL DEFAULT '0', `quest` mediumint unsigned NOT NULL DEFAULT '0', PRIMARY KEY (`id`,`quest`));
INSERT INTO `creature_questrelation` VALUES (110,500),(99,500);
-- Game objects: a wanted poster (4001), and the resource nodes, chests (type 3) opened with a skill lock (data0: 38 a mining
-- one, 29 an herbalism one, 77 a quest chest, neither a node), their loot (data1), uses (data4-5): a vein 2-4 times (5001, and
-- 5003 a twin with the same table), an herb bush once (5002), a chest locked by a quest item (5004) and an herb that gives quest
-- items only (5005): neither is a node.
CREATE TABLE `gameobject_template` (`entry` mediumint unsigned NOT NULL DEFAULT '0', `type` tinyint unsigned NOT NULL DEFAULT '0', `displayId` mediumint unsigned NOT NULL DEFAULT '0', `name` varchar(100) NOT NULL DEFAULT '', `size` float NOT NULL DEFAULT '1', `data0` int NOT NULL DEFAULT '0', `data1` int NOT NULL DEFAULT '0', `data2` int NOT NULL DEFAULT '0', `data3` int NOT NULL DEFAULT '0', `data4` int NOT NULL DEFAULT '0', `data5` int NOT NULL DEFAULT '0', PRIMARY KEY (`entry`));
INSERT INTO `gameobject_template` VALUES (4001,2,1,'Avis de recherche',1,0,0,0,0,0,0),(5001,3,310,'Copper Vein',0.5,38,9500,0,1,2,4),(5002,3,269,'Peacebloom',0.5,29,9501,0,1,1,1),(5003,3,310,'Copper Vein',1,38,9500,0,1,2,4),(5004,3,1500,'Coffre scellé',1,77,9502,0,1,1,1),(5005,3,270,'Herbe de quête',1,29,9503,0,1,1,1);
CREATE TABLE `gameobject` (
  `guid` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `id` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `map` smallint(5) unsigned NOT NULL DEFAULT '0',
  `spawnMask` tinyint(3) unsigned NOT NULL DEFAULT '1',
  `position_x` float NOT NULL DEFAULT '0',
  `position_y` float NOT NULL DEFAULT '0',
  `position_z` float NOT NULL DEFAULT '0',
  `orientation` float NOT NULL DEFAULT '0',
  `spawntimesecsmin` int(10) unsigned NOT NULL DEFAULT '25',
  `spawntimesecsmax` int(10) unsigned NOT NULL DEFAULT '25',
  PRIMARY KEY (`guid`)
);
-- In 9001: a vein every 5 minutes (1), one every 10 (2, half as often), one that is 5001 or 5003 (3, through gameobject_spawn_entry),
-- two bushes of a pool where one stands at a time (4, 5), a bush only a holiday brings (6), the poster (7, no node) and a quest
-- chest (8); in 9002 a vein (9); a vein inside the instance (10, no nodes in dungeons); the quest herb (11).
INSERT INTO `gameobject` VALUES (1,5001,0,1,12,12,0,0,300,300),(2,5001,0,1,22,12,0,0,600,600),(3,0,0,1,32,12,0,0,300,300),(4,5002,0,1,42,12,0,0,300,300),(5,5002,0,1,52,12,0,0,300,300),(6,5002,0,1,62,12,0,0,300,300),
(7,4001,0,1,5,5,0,0,300,300),(8,5004,0,1,72,12,0,0,300,300),(9,5001,0,1,1010,1010,0,0,300,300),(10,5001,9100,1,30,0,0,0,300,300),(11,5005,0,1,82,12,0,0,300,300);
CREATE TABLE `gameobject_spawn_entry` (`guid` int unsigned NOT NULL, `entry` mediumint unsigned NOT NULL, PRIMARY KEY (`guid`,`entry`));
INSERT INTO `gameobject_spawn_entry` VALUES (3,5001),(3,5003);
CREATE TABLE `game_event_gameobject` (`guid` int(10) unsigned NOT NULL, `event` smallint(6) NOT NULL DEFAULT '0', PRIMARY KEY (`guid`));
INSERT INTO `game_event_gameobject` VALUES (6,12);
CREATE TABLE `pool_gameobject` (`guid` int(10) unsigned NOT NULL DEFAULT '0', `pool_entry` mediumint(8) unsigned NOT NULL DEFAULT '0', `chance` float unsigned NOT NULL DEFAULT '0', `description` varchar(255) NOT NULL, PRIMARY KEY (`guid`));
INSERT INTO `pool_gameobject` VALUES (4,51,0,'bush one'),(5,51,0,'bush two');
CREATE TABLE `pool_gameobject_template` (`id` mediumint(8) unsigned NOT NULL DEFAULT '0', `pool_entry` mediumint(8) unsigned NOT NULL DEFAULT '0', `chance` float unsigned NOT NULL DEFAULT '0', `description` varchar(255) NOT NULL, PRIMARY KEY (`id`));
CREATE TABLE `gameobject_questrelation` (`id` mediumint unsigned NOT NULL DEFAULT '0', `quest` mediumint unsigned NOT NULL DEFAULT '0', PRIMARY KEY (`id`,`quest`));
INSERT INTO `gameobject_questrelation` VALUES (4001,501);

CREATE TABLE `creature_loot_template` (
  `entry` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `item` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `ChanceOrQuestChance` float NOT NULL DEFAULT '100',
  `groupid` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `mincountOrRef` mediumint(9) NOT NULL DEFAULT '1',
  `maxcount` tinyint(3) unsigned NOT NULL DEFAULT '1',
  `condition_id` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `comments` varchar(300) DEFAULT '',
  PRIMARY KEY (`entry`,`item`)
);
INSERT INTO `creature_loot_template` VALUES
(101,2001,60,0,1,1,0,'gray fang'),(101,2002,30,0,1,2,0,'cloth, 1-2'),(101,2003,-50,0,1,1,0,'quest only'),(101,0,5,0,-900,2,0,'reference, twice'),
(102,2004,0,1,1,1,0,''),(102,2005,0,1,1,1,0,''),(102,2006,25,2,1,1,0,''),(102,2010,25,2,1,1,0,''),(102,2007,10,0,1,1,5,'with a condition'),(102,9999,10,0,1,1,0,'missing item'),
(201,2001,50,0,1,1,0,'gray fang'),(202,2002,40,0,1,2,0,'cloth'),(202,2013,10,0,1,1,0,'a set piece off trash'),(203,2006,100,0,1,1,0,'the chief''s plate'),(203,2012,25,0,1,1,0,'a set piece off a boss'),
(204,2011,0,1,1,1,0,'a blade or a cloak'),(204,2010,0,1,1,1,0,''),(204,2007,100,0,1,1,77,'a ring for the holiday only'),(206,2004,100,0,1,1,0,'');

-- The nodes' loot (9500 a vein: ore always, stone 44 % for 1-2, a gem at 1 % in a group; 9501 a bush: herbs 1-3 and a quest
-- row at -100 %; 9502 the quest chest's) and the wolf's skinning loot (9600: leather 40 % or scraps 60 %, one group).
CREATE TABLE `gameobject_loot_template` (`entry` mediumint(8) unsigned NOT NULL DEFAULT '0', `item` mediumint(8) unsigned NOT NULL DEFAULT '0', `ChanceOrQuestChance` float NOT NULL DEFAULT '100', `groupid` tinyint(3) unsigned NOT NULL DEFAULT '0', `mincountOrRef` mediumint(9) NOT NULL DEFAULT '1', `maxcount` tinyint(3) unsigned NOT NULL DEFAULT '1', `condition_id` mediumint(8) unsigned NOT NULL DEFAULT '0', `comments` varchar(300) DEFAULT '', PRIMARY KEY (`entry`,`item`));
INSERT INTO `gameobject_loot_template` VALUES (9500,2101,100,0,1,1,0,'ore'),(9500,2102,44,0,1,2,0,'stone, 1-2'),(9500,2103,1,1,1,1,0,'a gem'),(9501,2104,100,0,1,3,0,'herb, 1-3'),(9501,2003,-100,0,1,1,0,'a quest item'),(9502,2007,100,0,1,1,0,'the chest'),(9503,2003,-100,0,1,1,0,'quest items only');
CREATE TABLE `skinning_loot_template` (`entry` mediumint(8) unsigned NOT NULL DEFAULT '0', `item` mediumint(8) unsigned NOT NULL DEFAULT '0', `ChanceOrQuestChance` float NOT NULL DEFAULT '100', `groupid` tinyint(3) unsigned NOT NULL DEFAULT '0', `mincountOrRef` mediumint(9) NOT NULL DEFAULT '1', `maxcount` tinyint(3) unsigned NOT NULL DEFAULT '1', `condition_id` mediumint(8) unsigned NOT NULL DEFAULT '0', `comments` varchar(300) DEFAULT '', PRIMARY KEY (`entry`,`item`));
INSERT INTO `skinning_loot_template` VALUES (9600,2105,40,1,1,1,0,'leather'),(9600,2106,60,1,1,1,0,'scraps');

CREATE TABLE `reference_loot_template` LIKE `creature_loot_template`;
CREATE TABLE `reference_loot_template` (`entry` mediumint(8) unsigned NOT NULL DEFAULT '0', `item` mediumint(8) unsigned NOT NULL DEFAULT '0', `ChanceOrQuestChance` float NOT NULL DEFAULT '100', `groupid` tinyint(3) unsigned NOT NULL DEFAULT '0', `mincountOrRef` mediumint(9) NOT NULL DEFAULT '1', `maxcount` tinyint(3) unsigned NOT NULL DEFAULT '1', `condition_id` mediumint(8) unsigned NOT NULL DEFAULT '0', `comments` varchar(300) DEFAULT '', PRIMARY KEY (`entry`,`item`));
INSERT INTO `reference_loot_template` VALUES (900,2008,0,1,1,1,0,''),(900,2009,0,1,1,1,0,'');

CREATE TABLE `item_template` (
  `entry` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `class` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `subclass` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `name` varchar(255) NOT NULL DEFAULT '',
  `Quality` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `SellPrice` int(10) unsigned NOT NULL DEFAULT '0',
  `InventoryType` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `AllowableClass` mediumint(9) NOT NULL DEFAULT '-1',
  `ItemLevel` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `RequiredLevel` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `stat_type1` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `stat_value1` smallint(6) NOT NULL DEFAULT '0',
  `stat_type2` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `stat_value2` smallint(6) NOT NULL DEFAULT '0',
  `dmg_min1` float NOT NULL DEFAULT '0',
  `dmg_max1` float NOT NULL DEFAULT '0',
  `armor` smallint(5) unsigned NOT NULL DEFAULT '0',
  `delay` smallint(5) unsigned NOT NULL DEFAULT '1000',
  `RandomProperty` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `spellcategory_1` smallint(5) unsigned NOT NULL DEFAULT '0',
  `stackable` smallint(5) unsigned NOT NULL DEFAULT '1',
  `ItemSet` smallint(5) unsigned NOT NULL DEFAULT '0',
  `spellid_1` mediumint(8) NOT NULL DEFAULT '0',
  `startquest` mediumint(8) unsigned NOT NULL DEFAULT '0',
  `BuyPrice` int(10) unsigned NOT NULL DEFAULT '0',
  `BuyCount` tinyint(3) unsigned NOT NULL DEFAULT '1',
  `spellcategorycooldown_1` int(11) NOT NULL DEFAULT '-1',
  `ContainerSlots` tinyint(3) unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`entry`)
);
-- The last six rows are containers: 3101, 3102 and 3105 general bags (class 1 subclass 0) the vendors sell (3102 at 5 000 cp for a stack of 2), 3103 a
-- general bag sold in limited stock, 3104 a soul bag (class 1 subclass 1) and 3106 a quiver (class 11): neither of those two is a bag of the game.
INSERT INTO `item_template` VALUES
(2001,15,0,'Croc d\'essai',0,7,0,-1,1,0,0,0,0,0,0,0,0,0,0,0,5,0,0,0,0,1,-1,0),
(2002,7,5,'Tissu d\'essai',1,12,0,-1,5,0,0,0,0,0,0,0,0,0,0,0,20,0,0,0,0,1,-1,0),
(2003,12,0,'Trophée d\'essai',1,0,0,-1,1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,1,-1,0),
(2004,4,2,'Tunique d\'essai',2,150,5,-1,9,4,3,3,0,0,0,0,40,0,0,0,1,0,0,0,0,1,-1,0),
(2005,2,7,'Épée d\'essai',2,200,13,-1,10,5,4,2,0,0,6,12,0,2200,0,0,1,0,0,0,0,1,-1,0),
(2098,2,10,'Bâton de départ',1,1,17,-1,2,1,0,0,0,0,2,4,0,3000,0,0,1,0,0,0,0,1,-1,0),
(2099,2,7,'Lame de départ',1,1,21,-1,2,1,0,0,0,0,1,3,0,1900,0,0,1,0,0,0,0,1,-1,0),
(2006,4,4,'Cuirasse d\'essai',3,900,5,-1,45,40,4,8,7,6,0,0,300,0,0,0,1,0,0,0,0,1,-1,0),
(2007,4,0,'Anneau d\'essai',3,500,11,-1,12,7,7,4,0,0,0,0,0,0,0,0,1,0,0,0,0,1,-1,0),
(2008,4,3,'Bottes de mailles d\'essai',2,400,8,-1,41,41,0,0,0,0,0,0,120,0,612,0,1,0,0,0,0,1,-1,0),
(2009,2,10,'Bâton d\'essai',2,300,17,1024,11,6,5,4,6,3,15,25,0,3400,0,0,1,0,0,0,0,1,-1,0),
(2010,4,1,'Cape d\'essai',2,100,16,-1,10,5,7,2,0,0,0,0,15,0,0,0,1,0,0,0,0,1,-1,0),
(2011,2,7,'Lame du seigneur',3,1500,13,-1,26,21,4,5,0,0,20,38,0,2600,0,0,1,0,0,0,0,1,-1,0),
(2012,4,4,'Heaume du Vaillant',3,800,1,-1,25,20,4,6,7,5,0,0,250,0,0,0,1,77,0,0,0,1,-1,0),
(2013,4,4,'Gantelets du Vaillant',3,500,10,-1,24,20,4,4,0,0,0,0,180,0,0,0,1,77,0,0,0,1,-1,0),
(2014,4,4,'Bottes du Vaillant',3,500,8,-1,24,20,7,4,0,0,0,0,190,0,0,0,1,77,0,0,0,1,-1,0),
(2015,4,0,'Anneau oublié',3,500,11,-1,24,20,7,3,0,0,0,0,0,0,0,0,1,78,0,0,0,1,-1,0),
(2016,4,2,'Gants d\'essai',2,60,10,-1,8,3,3,2,0,0,0,0,25,0,0,0,1,0,0,0,0,1,-1,0),
(2017,2,15,'Dague d\'essai',1,40,13,-1,7,2,0,0,0,0,3,7,0,1800,0,0,1,0,0,0,0,1,-1,0),
(3007,0,0,'Viande séchée d\'essai',1,1,0,-1,5,1,0,0,0,0,0,0,0,0,0,11,5,0,433,0,0,1,-1,0),
(3008,0,0,'Potion de soins d\'essai',1,5,0,-1,5,1,0,0,0,0,0,0,0,0,0,4,5,0,0,0,0,1,-1,0),
(3001,0,0,'Pain d\'essai',1,1,0,-1,5,1,0,0,0,0,0,0,0,0,0,11,1,0,433,0,0,1,-1,0),
(3002,0,0,'Viande d\'essai',1,1,0,-1,5,1,0,0,0,0,0,0,0,0,0,11,1,0,433,0,0,1,-1,0),
(3003,0,0,'Eau d\'essai',1,1,0,-1,5,1,0,0,0,0,0,0,0,0,0,59,1,0,430,0,0,1,-1,0),
(3004,0,0,'Pain frais d\'essai',1,6,0,-1,15,5,0,0,0,0,0,0,0,0,0,11,1,0,434,0,0,1,-1,0),
(3005,0,0,'Lait d\'essai',1,6,0,-1,15,5,0,0,0,0,0,0,0,0,0,59,1,0,1131,0,0,1,-1,0),
(3006,0,0,'Bière d\'essai',1,1,0,-1,1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,1,-1,0),
(3009,12,0,'Ordres d\'essai',1,0,0,-1,1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,504,0,1,-1,0),
(2101,7,7,'Minerai d\'essai',1,5,0,-1,1,0,0,0,0,0,0,0,0,0,0,0,10,0,0,0,0,1,-1,0),
(2102,7,7,'Pierre d\'essai',1,1,0,-1,1,0,0,0,0,0,0,0,0,0,0,0,10,0,0,0,0,1,-1,0),
(2103,7,8,'Gemme d\'essai',2,150,0,-1,5,0,0,0,0,0,0,0,0,0,0,0,20,0,0,0,0,1,-1,0),
(2104,7,9,'Herbe d\'essai',1,10,0,-1,1,0,0,0,0,0,0,0,0,0,0,0,20,0,0,0,0,1,-1,0),
(2105,7,6,'Cuir d\'essai',1,15,0,-1,3,0,0,0,0,0,0,0,0,0,0,0,10,0,0,0,0,1,-1,0),
(2106,7,6,'Chutes de cuir d\'essai',0,2,0,-1,1,0,0,0,0,0,0,0,0,0,0,0,20,0,0,0,0,1,-1,0),
(3010,0,3,'Potion de vie d\'essai',1,5,0,-1,5,1,0,0,0,0,0,0,0,0,0,4,5,0,3010,0,30,1,90000,0),
(3011,0,3,'Potion de mana d\'essai',1,5,0,-1,5,1,0,0,0,0,0,0,0,0,0,4,5,0,3011,0,40,1,90000,0),
(3101,1,0,'Petite sacoche d\'essai',1,25,18,-1,1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,500,1,-1,6),
(3102,1,0,'Sac de cuir d\'essai',1,60,18,-1,1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,5000,2,-1,8),
(3105,1,0,'Sac de toile d\'essai',1,40,18,-1,1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,1800,1,-1,8),
(3103,1,0,'Sac rare d\'essai',2,90,18,-1,1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,9000,1,-1,10),
(3104,1,1,'Bourse d\'âmes d\'essai',1,50,18,-1,1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,4000,1,-1,12),
(3106,11,2,'Carquois d\'essai',1,30,18,-1,1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,2000,1,-1,8),
-- The Hearthstone (6948): the world keeps its cooldown, an hour.
(6948,15,0,'Pierre de foyer d\'essai',1,0,0,-1,1,0,0,0,0,0,0,0,0,0,0,0,1,0,8690,0,0,1,3600000,0);

-- The food's and drink's spells (their Food aura 84 or Drink aura 85, a tick's points, the duration's index): the bread
-- 61 life in 18 s, the fresh bread 243 in 21 s, the water 151 mana in 18 s; the milk's spell (1131) is missing.
-- The twelve gathering spells (Mining, Herb Gathering, Skinning, four ranks each) as the dump has them: the cast time's index
-- (28 3.2 s, 6 5 s, 5 2 s, 20 2.5 s, 14 3 s), OPEN_LOCK (33) and SKILL (118) for a node's, SKINNING (95) and SKILL for a corpse's.
CREATE TABLE `spell_template` (`Id` int unsigned NOT NULL DEFAULT '0', `DurationIndex` int unsigned NOT NULL DEFAULT '0', `EffectBaseDice1` int unsigned NOT NULL DEFAULT '0', `EffectBasePoints1` int NOT NULL DEFAULT '0', `EffectApplyAuraName1` int unsigned NOT NULL DEFAULT '0', `EffectAmplitude1` int unsigned NOT NULL DEFAULT '0', `SpellName` varchar(120) NOT NULL DEFAULT '', `Rank1` varchar(50) NOT NULL DEFAULT '', `CastingTimeIndex` int unsigned NOT NULL DEFAULT '0', `Effect1` int unsigned NOT NULL DEFAULT '0', `Effect2` int unsigned NOT NULL DEFAULT '0', `Effect3` int unsigned NOT NULL DEFAULT '0', `EffectMiscValue1` int NOT NULL DEFAULT '0', `EffectMiscValue2` int NOT NULL DEFAULT '0', `EffectDieSides1` int unsigned NOT NULL DEFAULT '0', PRIMARY KEY (`Id`));
INSERT INTO `spell_template` VALUES (433,85,1,16,84,0,'','',0,0,0,0,0,0,0),(434,86,1,57,84,0,'','',0,0,0,0,0,0,0),(430,85,1,41,85,0,'','',0,0,0,0,0,0,0),
(2575,0,0,0,0,0,'Mining','Apprentice',28,33,118,0,3,186,0),(2576,0,0,0,0,0,'Mining','Journeyman',28,33,118,0,3,186,0),(3564,0,0,0,0,0,'Mining','Expert',28,33,118,0,3,186,0),(10248,0,0,0,0,0,'Mining','Artisan',28,33,118,0,3,186,0),
(2366,0,0,0,0,0,'Herb Gathering','Apprentice',6,33,118,0,2,182,0),(2368,0,0,0,0,0,'Herb Gathering','Journeyman',6,33,118,0,2,182,0),(3570,0,0,0,0,0,'Herb Gathering','Expert',6,33,118,0,2,182,0),(11993,0,0,0,0,0,'Herb Gathering','Artisan',6,33,118,0,2,182,0),
(8613,0,0,0,0,0,'Skinning','Apprentice',5,95,118,0,0,393,0),(8617,0,0,0,0,0,'Skinning','Journeyman',20,95,118,0,0,393,0),(8618,0,0,0,0,0,'Skinning','Expert',14,95,118,0,0,393,0),(10768,0,0,0,0,0,'Skinning','Artisan',14,95,118,0,0,393,0),
(3010,0,1,4,0,0,'Potion d\'essai','',0,10,0,0,0,0,9),(3011,0,1,9,0,0,'Potion de mana d\'essai','',0,30,0,0,0,0,11);

-- The profession trainers' rows (the dump's): learn spell, price, skill line (0 for the Apprentice rows), skill asked, level.
CREATE TABLE `npc_trainer` (`entry` mediumint(8) NOT NULL DEFAULT '0', `spell` mediumint(8) NOT NULL DEFAULT '0', `spellcost` int(10) unsigned NOT NULL DEFAULT '0', `reqskill` smallint(5) unsigned NOT NULL DEFAULT '0', `reqskillvalue` smallint(5) unsigned NOT NULL DEFAULT '0', `reqlevel` tinyint(3) unsigned NOT NULL DEFAULT '0', `ReqAbility1` int NOT NULL DEFAULT '0', `ReqAbility2` int NOT NULL DEFAULT '0', `ReqAbility3` int NOT NULL DEFAULT '0', `condition_id` int NOT NULL DEFAULT '0', PRIMARY KEY (`entry`,`spell`));
INSERT INTO `npc_trainer` VALUES
(1681,2581,10,0,0,0,0,0,0,0),(1681,2582,500,186,50,0,0,0,0,0),(1681,3568,4500,186,125,0,0,0,0,0),(1681,10249,50000,186,200,0,0,0,0,0),
(812,2372,10,0,0,0,0,0,0,0),(812,2373,500,182,50,0,0,0,0,0),(812,3571,5000,182,125,0,0,0,0,0),(812,11994,50000,182,200,0,0,0,0,0),
(1292,8615,10,0,0,0,0,0,0,0),(1292,8619,500,393,50,0,0,0,0,0),(1292,8620,5000,393,125,0,0,0,0,0),(1292,10769,50000,393,200,35,0,0,0,0),
(3355,2581,10,0,0,0,0,0,0,0);

CREATE TABLE `locales_creature` (`entry` mediumint(8) unsigned NOT NULL DEFAULT '0', `name_loc1` varchar(100) NOT NULL DEFAULT '', `name_loc2` varchar(100) NOT NULL DEFAULT '', PRIMARY KEY (`entry`));
INSERT INTO `locales_creature` VALUES (101,'Wolf of trial','Loup traduit'),(102,'Bandit','');

-- Two innkeepers (NpcFlags 0x80): the bread and the water at level 1 are the most sold, meat and beer aren't kept. Vendors 120 and 121
-- are not creatures of the dump (the bags they sell are the merchant's: the bag items 3101-3106 above).
CREATE TABLE `npc_vendor` (`entry` mediumint(8) unsigned NOT NULL DEFAULT '0', `item` mediumint(8) unsigned NOT NULL DEFAULT '0', `maxcount` tinyint(3) unsigned NOT NULL DEFAULT '0', PRIMARY KEY (`entry`,`item`));
INSERT INTO `npc_vendor` VALUES (105,3001,0),(105,3003,0),(110,3001,0),(110,3002,0),(110,3003,0),(110,3004,0),(110,3005,0),(110,3006,0),
(120,3101,0),(120,3102,0),(120,3103,1),(120,3104,0),(120,3106,0),(121,3101,0),
(130,3010,0),(130,3011,0);
-- A general goods vendor's template (npc_vendor_template, as the dump shares goods among vendors): a sack, always in stock.
CREATE TABLE `npc_vendor_template` (`entry` mediumint(8) unsigned NOT NULL DEFAULT '0', `item` mediumint(8) unsigned NOT NULL DEFAULT '0', `maxcount` tinyint(3) unsigned NOT NULL DEFAULT '0', PRIMARY KEY (`entry`,`item`));
INSERT INTO `npc_vendor_template` VALUES (7001,3105,0);

-- The gossip menus' options: the innkeeper's menu 110 offers the binder option (8); the vendor 105, flagged as an innkeeper too, has none (the dump's horse and kodo sellers).
CREATE TABLE `gossip_menu_option` (`menu_id` smallint(6) unsigned NOT NULL DEFAULT '0', `id` smallint(6) unsigned NOT NULL DEFAULT '0', `option_icon` mediumint(8) unsigned NOT NULL DEFAULT '0', `option_text` text, `option_id` tinyint(3) unsigned NOT NULL DEFAULT '0', `npc_option_npcflag` int(10) unsigned NOT NULL DEFAULT '0', `action_menu_id` mediumint(8) NOT NULL DEFAULT '0', `action_poi_id` mediumint(8) unsigned NOT NULL DEFAULT '0', `action_script_id` mediumint(8) unsigned NOT NULL DEFAULT '0', `box_coded` tinyint(3) unsigned NOT NULL DEFAULT '0', `box_money` int(11) unsigned NOT NULL DEFAULT '0', `box_text` text, `condition_id` int(11) unsigned NOT NULL DEFAULT '0', PRIMARY KEY (`menu_id`,`id`));
INSERT INTO `gossip_menu_option` VALUES (110,0,5,'Make this inn your home.',8,128,0,0,0,0,0,'',0);

CREATE TABLE `locales_item` (`entry` mediumint(8) unsigned NOT NULL DEFAULT '0', `name_loc1` varchar(255) NOT NULL DEFAULT '', `name_loc2` varchar(255) NOT NULL DEFAULT '', PRIMARY KEY (`entry`));
INSERT INTO `locales_item` VALUES (3004,'Fresh test bread','Pain tout frais');

-- Loot conditions: type 2 (an item held, item 2001 the wolf drops) is kept as a condition of the world, type 26 (a holiday) leaves its row out.
CREATE TABLE `conditions` (`condition_entry` mediumint unsigned NOT NULL, `type` tinyint NOT NULL DEFAULT '0', `value1` mediumint unsigned NOT NULL DEFAULT '0', `value2` mediumint unsigned NOT NULL DEFAULT '0', PRIMARY KEY (`condition_entry`));
INSERT INTO `conditions` VALUES (5,2,2001,1),(77,26,141,0);

CREATE TABLE `instance_template` (`map` smallint unsigned NOT NULL, `parent` smallint unsigned NOT NULL DEFAULT '0', `levelMin` tinyint unsigned NOT NULL DEFAULT '0', `levelMax` tinyint unsigned NOT NULL DEFAULT '0', `maxPlayers` tinyint unsigned NOT NULL DEFAULT '0', `reset_delay` int unsigned NOT NULL DEFAULT '0', `ghostEntranceMap` smallint NOT NULL DEFAULT '0', `ghostEntranceX` float NOT NULL DEFAULT '0', `ghostEntranceY` float NOT NULL DEFAULT '0', `ScriptName` varchar(128) NOT NULL DEFAULT '', `mountAllowed` tinyint NOT NULL DEFAULT '0', PRIMARY KEY (`map`));
INSERT INTO `instance_template` VALUES (9100,0,20,0,10,0,0,20,20,'',0),(9200,0,30,33,40,7,0,1000,1000,'',0);

-- Doors: into 9100, out of it (to the continent, ignored), and the two doors of 9200.
CREATE TABLE `areatrigger_teleport` (`id` mediumint unsigned NOT NULL, `name` text, `required_level` tinyint unsigned NOT NULL DEFAULT '0', `target_map` smallint unsigned NOT NULL DEFAULT '0', `target_position_x` float NOT NULL DEFAULT '0', `target_position_y` float NOT NULL DEFAULT '0', `target_position_z` float NOT NULL DEFAULT '0', `target_orientation` float NOT NULL DEFAULT '0', PRIMARY KEY (`id`));
INSERT INTO `areatrigger_teleport` VALUES (7001,'Caverne d\'essai - Entering',15,9100,0,0,0,0),(7002,'Caverne d\'essai - Exiting',0,0,20,20,0,0),(7003,'Les Ailes - Entering West',25,9200,0,0,0,0),(7004,'Les Ailes - Entering East',25,9200,1000,0,0,0);

CREATE TABLE `item_enchantment_template` (`entry` mediumint unsigned NOT NULL DEFAULT 0, `ench` mediumint unsigned NOT NULL DEFAULT 0, `chance` float NOT NULL DEFAULT 0, PRIMARY KEY (`entry`, `ench`));
INSERT INTO `item_enchantment_template` VALUES (612,5,60),(612,6,40);

/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
-- Dump completed; the end.

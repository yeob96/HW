package com.gongmae.backend.community;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.gongmae.backend.common.ImageDiskStorage;

/** 커뮤니티 글 사진 보관소 */
@Component
class CommunityImageStorage extends ImageDiskStorage {

	CommunityImageStorage(@Value("${app.community.storage-dir:./data/community}") String dir) {
		super(dir);
	}
}

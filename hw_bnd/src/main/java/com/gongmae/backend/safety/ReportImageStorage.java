package com.gongmae.backend.safety;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.gongmae.backend.common.ImageDiskStorage;

/** 신고 증거 사진 보관소 */
@Component
class ReportImageStorage extends ImageDiskStorage {

	ReportImageStorage(@Value("${app.safety.storage-dir:./data/safety}") String dir) {
		super(dir);
	}
}

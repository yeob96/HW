package com.gongmae.backend.listing;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.gongmae.backend.common.ImageDiskStorage;

/** 매물 사진 보관소 */
@Component
class ListingImageStorage extends ImageDiskStorage {

	ListingImageStorage(@Value("${app.listing.storage-dir:./data/listing}") String dir) {
		super(dir);
	}
}

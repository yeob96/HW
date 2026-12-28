package com.gongmae.backend.home;

import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface HomeWishRepository extends JpaRepository<HomeWish, UUID> {
}
